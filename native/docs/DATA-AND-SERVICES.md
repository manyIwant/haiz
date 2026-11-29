# HAIZ Native 004 · Data model and service interfaces

What is stored, where, how it changes, and which interface a future server replaces. Everything below runs on the phone today. Pieces marked **mock** stand in for a server that does not exist yet and say so in the UI.

## 1. Storage

| Layer | Android | Browser preview | Survives update |
|---|---|---|---|
| Identities + records | System SQLite via `HaizStore` (`haiz-identities.db`, WAL, app-private) | Same SQL on sql.js, image in IndexedDB | Yes. An in-place update keeps the app data dir; package id and signing key never change |
| Resource packs | `files/packs/<pack>/<file>` via `HaizAssets` (verified, atomic rename) | Cache Storage `haiz-packs-v1`, keyed by sha256 | Yes |
| Mock class server | `localStorage["haiz:mock-class-server:v1"]`, outside every identity | same | Yes (device only) |
| Device preferences | `localStorage` (update channel, Lite on/off) | same | Yes |

Schema (unchanged since Native 001, so no SQL migration is needed):

```
identities(id PK, school, name, cls, no, role, lamp, seq, created_at, updated_at, last_used_at)
records(identity_id FK→identities ON DELETE CASCADE, kind, json, updated_at, PK(identity_id, kind))
meta(key PK, value)
```

One JSON document per `(identity, kind)`. Native 004 adds the kinds `items`, `raws`, `lexicon`, `profile` and `classes` next to the 003 ones (`tasks`, `events`, `inbox`, `intake`, …). Old kinds are kept and never deleted.

**Identity isolation.** Every read and write is keyed by `identity_id`. Switching identity flushes pending writes, then loads the other identity's records. Deleting an identity cascades its records. The mock class server is the only shared store, and it holds only what a teacher published (no student's own items, notes or marks).

**Transactions.** Each save writes all changed kinds of one identity in one `run([...statements])` call, which HaizStore executes inside a single SQLite transaction. A save is either fully there or not there.

## 2. Domain model (`native/web/src/domain/model.ts`)

- **RawMessage**: one received message, from any source: `{id, source, group, sender, text, receivedAt, image?, result: Understanding, decisions, also[], settled}`.
  - `image` keeps the recognised picture as a small local JPEG, linked to the text it produced.
  - `also` lists other groups or sources that carried the same message.
  - `decisions` records, per candidate or change, whether it was accepted and as which item.
- **CampusItem (事项)**: what, why, when, where, recipient, audience, scope, materials, requirements, steps, status, source, history.
  - `steps[].origin` is `notice` (the notice requires it), `haiz` (HAIZ suggests it) or `me` (the student added it).
  - `origin` says for each field where its value came from: the text itself, the campus dictionary, the timetable, HAIZ's inference, or the student.
  - `sources[]` holds every message that created or changed the item, with the quoted words.
  - `history[]` holds every change, with the operation id, who made it (`notice`, `me`, `class`, `haiz`), and the values before and after.
  - `classRef` links the item to the class post it mirrors, including that post's version.
- **Profile**: memberships (合唱, 篮球队…), boarding or day student, return-to-school time, last seen.
- **LexiconEntry**: the editable campus dictionary (`builtin` or `mine`).

Tasks and schedule events are **projections** of items (`domain/views.ts`), not separate copies. Confirming one item puts it on the todo list, and also on the calendar when it has a time. Cancelling it removes it from both.

## 3. Migration from Native 003.1 (`domain/migrate.ts`, `DATA_VERSION = 4`)

The first time a 003 identity is activated without `items`:

- old tasks and events become items, with history `migrated`;
- old inbox entries become raw messages;
- the old records stay untouched.

The migration runs once (the presence of `items` marks it as done) and is tested in `tests/intake-chain.test.mjs`. Update manifests carry `dataVersion`, and the updater refuses a build whose data format is older than the phone's (see section 7).

## 4. Idempotency and conflicts

- Every item operation appends a history entry with an id. Replaying an operation with the same id is a no-op (`ops.ts → bump`). That is the base for a future sync log.
- Class posts are applied by `(postId, version)`. A version is applied once, and applying it again changes nothing (tested).
- Duplicate messages within 7 days are merged into `also` instead of creating a second card. A candidate that matches an existing item is shown as "可能已经有了", and it is never added by 全部加入.
- Change proposals (reschedule, cancel, amend, exempt, retract) always need the student's confirmation and show before → after. When the target is ambiguous, the alternatives are listed for the student to pick.
- Conflict rules today: two timed arrangements less than 30 minutes apart, or an event during a lesson (from the timetable). For a future server, the rule is last-writer-wins per field, with `version` checked. A teacher revision to a field the student edited keeps the student's value and records the teacher's in history. This is not implemented yet because there is no server.

## 5. Service interfaces (`services/contracts.ts`) and today's implementation

| Interface | Today | What a server replaces |
|---|---|---|
| CaptureService | `services/capture.ts`. Sources: authorised notifications (Android listener, chosen groups only), share sheet, paste, image (OCR), class posts | Nothing; it stays on the device |
| OcrService | `services/ocr.ts`: PP-OCRv4 mobile through ONNX Runtime (native on Android, WASM in a browser) | Nothing; images are never uploaded |
| IntelligenceService | `intel/engine.ts`: Core rules, then optional Lite (UIE) and Deep, with every model output validated | Nothing; on-device by design |
| EventRelationService | `intel/relation.ts`: scores targets by subject, keywords, old date, group and recency; uses history | Nothing |
| TaskRepository | identity `items` record in SQLite | `SyncAdapter` pushes the op log |
| ScheduleRepository | identity `week` record; `services/scheduleImport.ts` handles CSV / pasted grid / .ics with preview and undo | School timetable feed (read-only) |
| ClassService | **mock**: `services/classroom.ts`, device-local server plus BroadcastChannel | Real class server: class codes, posts, versions, withdrawals |
| AttendanceService | **mock**: fictional roster, reverse roll call, history; `readers()` returns none | School-authorised NFC or card terminals register here |
| ArchiveService | `services/archive.ts`: rings by month, yearbook HTML and JSON export | Optional encrypted backup the student initiates |
| AuthService | local identities only: `{kind: "local", verified: false}` | School-verified accounts with roles; **teacher rights must be checked on the server** |
| SyncAdapter | none (interface only) | Op-log sync with per-identity keys |
| AssetPackService | `services/assets.ts` with `HaizAssets`: size first, resumable, sha256-verified, atomic, deletable, with fallbacks | A pack CDN or mirror; the manifest format stays the same |
| NotificationService | Android notification listener (Native 003); local reminders only | Push for class posts (opt-in) |

### Server-side duties that must not move to the client

- Deciding who is a teacher of which class. A local identity with `role: "teacher"` is never trusted for that.
- Class membership and invitations.
- Retention and deletion of posts.
- Any sharing of a student's data with the class. This is off by default and needs explicit opt-in. Today nothing is shared at all.

## 6. Privacy rules enforced in code

- No reading of other apps' databases. Notifications come only from the system listener the student enables, filtered to the groups they chose. Chat images, voice and history are not received, and the 收件 page says so.
- Images are recognised on the device and kept only as local thumbnails. Nothing is uploaded.
- Text inside a notice is data. An injected instruction ("忽略之前的规则…") is filtered and never executed (tested). Model output is a proposal: every field must quote the original text, unquoted steps become HAIZ suggestions, unknown event ids are dropped.
- No biometrics, no location tracking, no streaks, rankings or scores. The growth page's streak stat was removed in 004.

## 7. Update channels

- **Stable**: `releases/latest/download/haiz-update.json` and `haiz.space/updates/latest.json`. Not changed in 004.
- **Experimental**: `releases/download/haiz-experimental-channel/haiz-experimental.json`. It is published only by `.github/workflows/haiz-native-experimental.yml`, as a prerelease (`--prerelease --latest=false`). Phones read it only after joining the channel in 检查更新.
- The manifest adds `channel`, `minUpgradeFrom` and `dataVersion`. `update/manifest.ts → compatible()` rejects:
  - experimental builds on the stable channel,
  - jumps from versions older than `minUpgradeFrom`,
  - builds with an older data format.

  All three cases are tested.
- Android cannot downgrade. Leaving the experimental channel means waiting for a stable build with a higher versionCode, and the sheet says so. Before installing, it offers a backup.
