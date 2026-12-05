# Candidate principles for the Hairline Skill (Afterword II)

## How the sources were studied

- **Read only.** Each repository was shallow-cloned to `/tmp/skills-src` at the commit listed below.
- **Nothing was run or installed.** No install script, hook, launcher, MCP server or global agent config was run, installed or changed.
- **Two sources ship executables, and neither was used:**
  - impeccable's `npx` launcher downloads a binary.
  - taste-skill registers a Stop hook.

**About the name.** No file called "Hairline Skill" exists in the HAIZ repository. `lucasmarkes/hairline` is the MIT isometric figure library that HAIZ vendors, not a design skill. So these are *candidates* for a HAIZ design skill. Until one is adopted, `DESIGN.md` remains the authority.

| Source | Commit | Licence | Notes |
|---|---|---|---|
| pbakaus/impeccable | fd00b34 | Apache-2.0 | Launcher downloads a binary; not used |
| Leonxlnx/taste-skill | 952435f | MIT | Has a Stop hook; aimed at marketing sites |
| nextlevelbuilder/ui-ux-pro-max-skill | d13dcbe | MIT | Style catalogue plus scripts; scripts not run |
| emilkowalski/skills | f2a50de | MIT | |
| jakubkrehel/skills | 672ae44 | MIT | |
| anthropics/skills · frontend-design | c82f95b | Apache-2.0 (LICENSE.txt in the skill) | |
| alchaincyf/huashu-design | 40db379 | MIT | |
| Nutlope/hallmark | 04977e1 | MIT | "Powered by Together AI"; website-oriented; no service used |
| ibelick/skills, ibelick/ui-skills | aa3806d, c15ee7f | MIT | The skills live in ibelick/skills |
| vercel-labs/agent-skills | 5a37a63 | MIT (README) | web-design-guidelines, writing-guidelines |
| lucasmarkes/hairline | 034f4bf | MIT | Figure library, not a skill |

Each principle below gives its **source** (what it was distilled from), its **scope** (where it applies in HAIZ) and its **limits** (where it must not be applied, or where it conflicts with something). "Applied" says where this round already uses it.

---

### P1. Weight follows consequence

The visual weight of a thing equals what happens if the student misses it. Big numerals are reserved for a lesson ending in 5 minutes or less, a lesson or event starting in 15 minutes or less, and a minute-precision deadline within the hour (said inline).

- **Source:** impeccable (hierarchy and cognitive-load checklist); the frontend-design warning against "hero metric" templates; Emil's "can you name the purpose?" test.
- **Scope:** Today, Schedule, Focus, any count or number.
- **Limits:**
  - Not for culture pages (年轮, 入画), where atmosphere *is* the content.
  - Never for a date-only time; see P3.
- **Applied:** `urgency()` in `afterword/motionmath.ts`.

### P2. Three materials: paper, object, glass

- **Paper** is the ground. Content is printed on it, with no cards.
- **Objects** are letters, stamps, photos and the slip of the original message. They are the only things with an edge and a shadow.
- **Glass** is the protected chrome: dock, rail and sheets.

A card inside a card is a defect.

- **Source:** huashu-design (material honesty); taste-skill's anti-"card soup" rule; the impeccable craft floor (no nested cards).
- **Scope:** every page.
- **Limits:**
  - Glass belongs to the protected dock, sidebar and sheet system. This principle describes it; it does not redesign it.
  - The ritual's dark desk is a stage, not a fourth material.

### P3. Certainty is drawn, never implied

- A time is shown at the precision it was given.
  - date only: "截止" or "全天", with a dashed whole-day band
  - period: "第 7 节后"
  - minute: a clock time, and a countdown only when urgent
- A guess is marked only when someone else's message could have been misread.
- A field-source badge appears only on items that came from a message.

- **Source:** HAIZ's own source and confirmation semantics, which are protected; impeccable heuristic 1 (visibility of system status).
- **Scope:** Today, Inbox, Item detail, Mailbox triggers.
- **Limits:** the student's own entries carry no certainty marks at all. Marking them would be noise.

### P4. Three colours, three meanings

- `--act` (jade): the one primary action.
- `--lamp`: now, here, you. It is the identity's own lamp colour.
- `--due` (lanren red): running out, or unread.

No other accent.

- **Source:** jakubkrehel better-colors (semantic tokens); frontend-design ("one accent, used sparingly"); the diagnosis of the old build, where two accent systems were fighting.
- **Scope:** the interface.
- **Limits:**
  - Stamps and prints use their own ink sets (the four print media are protected).
  - Subject colours in the timetable are data, not accents.

### P5. Serif is a voice, sans is the interface

The serif is used only for letters and official notices. Everything the app says is sans.

- **Source:** the frontend-design AI-cluster warning (cream paper plus serif display plus terracotta); Jakub better-typography.
- **Scope:** headings, titles, rows.
- **Limits:** the culture pages may keep their editorial serif.

### P6. Say it once, with the structure

- If the layout shows it, do not also say it.
- No sentences that narrate the UI ("每专注 5 分钟…").
- No trailing full stop on a status line.
- No "见下方".
- No `A · B · C` glue strings where a layout can separate the parts.

- **Source:**
  - Vercel writing-guidelines
  - Jakub better-writing: no blame, no exclamation marks, positive hints
  - the impeccable AI-tells list
- **Scope:** all copy.
- **Limits:**
  - Privacy and consequence statements stay. Examples: "只在本机识别", "你确认了，信才抵达", "卸载前请先导出备份". They are facts the student needs before acting.

### P7. One primary action per surface

Each sheet or section has at most one filled button. Secondary actions are line or ghost buttons. Everything else sits behind 更多.

An event that has not happened yet cannot be "completed". A conflict makes 改时间 the primary action.

- **Source:** impeccable (minimal choices); ui-ux-pro-max (action hierarchy).
- **Scope:** Item detail, Mailbox, Inbox candidates.
- **Limits:** the ritual's physical interactions (tear, stamp, seal) are gestures, not buttons, and are protected.

### P8. Motion has an origin and a meaning

Motion follows `MOTION.md`:
- Objects open from where they are and close back to where they are.
- A number turns in the direction it moved, short way round, once per change.
- A value that changes every second does not animate.
- Only transform, opacity and clip-path are animated.

- **Source:**
  - Emil (frequency table: 100+ times a day means no animation; ease-out, never ease-in; UI under 300 ms, with sheets the exception)
  - Jakub better-motion
  - Vercel web-design-guidelines (reduced motion, compositor-only properties)
  - the reference video's iris and digit roll
- **Scope:** everything inside the protected shell.
- **Limits:**
  - The dock's liquid motion and the page transitions are protected and out of scope.
  - The ritual open runs 460 ms, deliberately above 300 ms, because it is a full-screen stage.

### P9. A finger is 44 px

Touch targets are at least 44 × 44 on phone and 40 × 40 on desktop. A smaller-looking control gets a pseudo-element hit area.

- **Source:** Jakub better-accessibility (WCAG 2.5.8 baseline is 24 px; 44 px and 40 px are heuristics "where density permits").
- **Scope:** check circles, header buttons, row links, sheet close.
- **Limits:** dense desktop tables may stay at 40 px.

### P10. One timeline for demo data

Every number on every screen derives from one seeded timeline: what happened today, this week, and when the midterm is. A demo that contradicts itself breaks the "honest time" promise faster than any visual flaw.

- **Source:** the independent review (finding F1, P0); impeccable heuristic 4 (consistency).
- **Scope:** `data/demo.ts`, `post/sample.ts`, every count.
- **Limits:**
  - Real identity data is never rewritten.
  - The single source is for the demo layer only.

---

## Rejected or narrowed

- **taste-skill and hallmark: marketing-page heroes, bento grids, gradient meshes.** Wrong genre for a daily campus tool.
- **ui-ux-pro-max: named style presets** (glassmorphism, neo-brutalism…). The brief asks for an art direction from HAIZ's own world, not a style label. Kept only its action-hierarchy and contrast checks.
- **Dashboard-style "stat cards with deltas" from the reference video.** Rejected: see P1.
