# HAIZ · Signal — visual direction experiment (2026-12)

A bold, self-contained experiment for the website and the student app. It does not replace the
homepage, `lanren/`, `native/` or anything on haiz.space.

- `index.html` — web: boot terminal with real counts → the V4 榄仁 as ~44k points of light, leaves
  emerging with scroll (1923 → 2026) → red-leaf poster and leaf fall → the campus rising floor by floor
  around the tree → six acts menu → ERA5 rings disc → end.
- `app/index.html` — app: 今天 (the day as a tower poured floor by floor; drag time to preview),
  一周 (the week as a lit facade, exams as red windows), 专注 (red pour rising), 年轮 (ERA5 disc + the
  same day in every year), 校园 (real tree + campus, on demand).
- `lib/signal3d.js` (three.js layer), `lib/rings.js` (climate decode + disc).

References studied: two screen recordings supplied by the project owner (a construction-company site,
"VIGA", and a cinematic WebGL game page, "TUMI"). Borrowed ideas, not assets: scroll as construction,
condensed black type with one signal colour, boot terminal, hairline giant numerals, corner telemetry.
The signal colour is the 榄仁's own winter leaf red.

Data: `lanren/assets/{tree,island}.glb`, `rosettes.bin`, `tree.json`, `lanren/assets/campus-v3/architecture.glb`,
`assets/walk/campus.json`, `lanren/rings/data/climate.{bin,json}`. Courses, tasks and names in the app are
the same invented demo week as the native app and are marked 演示. The campus tree points in campus.json are a
model layout, not a survey. This uses the campus-v3 model the native app already ships; it is not a
modelling change and does not touch the Atelier / twin pipeline.

Run from the repository root: `python3 -m http.server 8000`, open `/experiments/signal/` and
`/experiments/signal/app/`. `tools/pack-artifact.sh <dir>` stages a copy for hosts that serve no
`.glb`/`.bin` (binaries become base64 JSON).

Checked: Chromium (SwiftShader) at 1440×900 and 390×844, all sections/tabs screenshotted; the page also
runs without WebGL (text, menu and rings still work). Not checked: real phones, frame rate, Safari.
