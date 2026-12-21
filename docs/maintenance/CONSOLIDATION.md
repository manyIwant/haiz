# HAIZ Consolidation · Round 01

Baseline: 9c8434cc7cb2d4bc22c8bdc78b55bbe040347124 (main).
Scope: reduce repository clutter without changing product behavior. This is a staged maintenance candidate, not a production deployment.

## Evidence and inventory
2,476 tracked files / 1,065,790,507 logical bytes. 229 identical Git-blob groups, 226,521,150 redundant logical bytes. Git already deduplicates identical blobs; this is not a prediction of clone size savings. Main is the GitHub Pages root; preserve all public runtime paths unless deployment compatibility is verified. At audit time: 183 branches, 71 open PRs (50 drafts).

## Round 01
- Archive 12 Flutter renderer .symbols files (17,163,250 bytes) from pocket/canvaskit and lamp-preview/app/canvaskit. Manifest: debug-symbols-archive.json; verified local copies in the owner's Asset Vault, and recoverable from the baseline commit.
- These files are not included in Pocket's explicit offline-shell precache; the six distinct renderer JS files had no explicit .symbols reference. Diagnostic symbolication is not part of the ordinary user experience; browser testing remains required before merge.
- Narrow ignore rules prevent regenerated, untracked copies from being added to the production snapshot in ordinary git add. Existing tracked files on other branches are not automatically untracked.
- No changes to WASM, renderer JS, OCR, application behavior, PWA cache version, routing, source data, production deployment or existing experimental branches.
- Run node scripts/audit-repository-assets.mjs HEAD to refresh the tracked inventory and duplicate summary locally. The script is read-only and does not fetch missing blobs or classify duplicates as safe to delete.

## Migration queue
1. Asset Vault: twin/assets/atelier (266.03 MB), character-lab/hunyuan/haiz-student.blend and source/ (75.60 MB), original evidence. Verify original hashes, access and links first. Preserve authoring source; do not remove working viewer dependencies.
2. Shared runtime assets: experimental/painting/twin vs twin/assets/runtime, campus-v3 architecture, other exact duplicates. Map every importer, URL, dynamic fetch, service worker and offline fallback; retain separate version semantics when needed.
3. Preview builds: app-preview, lamp-preview and pocket. Separate build outputs from source while preserving Pages URLs, offline installation, PDF and OCR. Do not remove a complete preview until its role and replacement are confirmed.
4. Labs: independent experiments, especially haiz-campus-toybox-original. Preserve licenses, histories and live routes before moving.
5. Historical renders and docs: keep representative evidence, archive bulk artifacts with hashes and provenance. Never delete unique research.
6. Branches/local clones: review active PRs, unique commits and dirty/untracked work before cleanup. Never auto-delete remote branches or rewrite Git history.

## Merge gate
Verify production-like static preview, Pocket and Lamp login and renderer on desktop/mobile (including offline reload), no new 404 or console errors; confirm tests and CI. The present change is not a complete functional certification.

## Rollback
Revert the maintenance commit or restore the exact paths from the baseline commit. Do not force-push main. No history rewriting or remote deletion is authorized by this round.
