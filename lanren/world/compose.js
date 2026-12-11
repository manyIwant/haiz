// How chapters 05 and 06 meet the campus: three compositions (pure data, Node-testable).
//
// The conflict (docs/HAIZ-WORLD-STAGE1-HANDOFF.md §9.1): with the campus laid under the
// tree as the data has it, V4's 05 view out of the crown meets 一号教学楼's north front
// 27 m away, and V4's 06 eye stands inside that building's footprint. The campus is dense
// round the tree (a building stands within 40 m in every direction), so no composition
// keeps both V4 shots *and* an open horizon; each gives something up:
//
//   b  (default) the campus turned 90° about the tree's root. Both V4 cameras are kept
//      exactly; 05 looks out of the crown over the north forecourt to 北门 and 科技楼 in
//      the sunset, 06 stands in the garden lane and looks back at the tree with 一号教学楼
//      behind it. What changes: the campus's bearing in V4's world (V4 had none: its
//      suns are art-directed per shot, campus "north" is unverified), so chapter 04's plan
//      is drawn with north to the left. The tree keeps its exact place on the campus.
//   a  the campus as the data lays it (north up in 04). 05 is V4 exactly with the campus
//      still beneath the water; it rises while the body drops to the ground; 06 is a new
//      eye in the north forecourt (V4's 06 eye is inside 一号教学楼), the sun moved with it.
//   c  V4's 05 and 06 kept exactly and the campus only after the walk begins. The film
//      ends where V4's 06 eye stands: inside 一号教学楼's footprint, so the walk cannot
//      start where the film ends. Kept as a demonstration; not recommended.
//
// Choose with ?compose=a|b|c (remembered for the session). Each composition is one
// rotation constant plus a few shot facts; plan, model, labels, picking and collision all
// follow from the same frame (lanren/map/geo.js makeFrame).

const D2R = Math.PI / 180;
export const EYE_H = 1.62;            // the blocky walker's eye above its feet (m)
export const GROUND_Y = -0.85;

export const COMPOSITIONS = {
  b: {
    id: 'b', title: 'B · 校园绕树转 90°', short: '保留 V4 第五、六幕两个机位；校园在第五幕已是立体',
    rotation: 90 * D2R,
    // the campus rises while the camera comes down from the map into the crown (04 → 05)
    rise: [3.08, 3.88],
    shot6: null,                       // V4's own 06 eye (feet on the campus ground)
    sun6: null
  },
  a: {
    id: 'a', title: 'A · 落地后显现', short: '保留第四幕北朝上；第五幕无校园，跃下时校园升起；第六幕改在树北前庭回望',
    rotation: 0,
    rise: [4.18, 4.46],               // buildings rise while the walker stands on the limb; the ground is campus before the landing
    shot6: { eye: [7.0, GROUND_Y + EYE_H, -34.0], look: [-1.2, 6.9, 0.2], fov: 40 },
    sun6: 269                          // V4's 06 light, turned with the new view (sun 77° to the right of the view)
  },
  c: {
    id: 'c', title: 'C · 漫游后才出现', short: '第五、六幕完全保持 V4；校园在交出控制权后才升起（06 落点在一号教学楼内，无法连续）',
    rotation: 0,
    rise: null,                        // only once the walk begins
    shot6: null,
    sun6: null
  }
};
// r: the campus turned 180° about the tree's root, so that V4's long low limb lies where the real
//    one does: along the east side of the forecourt, over the tall upright boulder it rests on
//    (twin/data/trees.json L_low_limb_on_boulder and boulders[0], calibrated on lanshu-1600: the
//    boulder lands 1.1 m from the limb's line). 05 keeps V4's eye; 06 stands on the photograph's
//    own sight line (twin/evidence/calibration/lanshu-1600.report.json: camera at (49.8, 22.7),
//    looking at the tree with 一号教学楼 behind it), drawn back to 25 m from the trunk so the whole
//    tree is in the frame. December 2026 (PROJECT SUBSTANCE, 06 rebuild).
COMPOSITIONS.r = {
  id: 'r', title: 'R · 横枝落在真实的立石上', short: '校园绕树转 180°：V4 的长横枝与实景横枝同向、落在同一块立石上；第六幕站在实拍照片的视线上回望',
  rotation: Math.PI,
  rise: [3.08, 3.88],
  // site (61.6, 28.1) → home (38.91 − X, Y − 17.67); the eye 1.62 m above the lawn, looking at the crown's middle
  // site (63.3, 36.8) → home (38.91 − X, Y − 17.67): 31 m from the trunk, 38° round from the photograph's
  // bearing so the whole crown and 一号教学楼's north face fit a 40° lens; the eye 1.62 m above the lawn
  shot6: { eye: [-24.4, GROUND_Y + EYE_H, 19.1], look: [-1.5, 5.8, 0.4], fov: 40 },
  // the stage-1 plan's lawn tree at site (55.6, 21.5) stands in that sight line and on the walk; the photo-derived twin
  // (twin/data/trees.json) has no tree there, so the plan's one is left out in this composition
  clearTrees: [[-16.7, 3.8, 1.5]],
  sun6: null
};
// the stage-1 campus simply left standing into 05 and 06 (the conflict itself; for comparison only)
COMPOSITIONS.n = {
  id: 'n', title: '基线 · 第一阶段校园原样留到 05/06', short: '不做取舍：V4 机位 + 数据原方位的立体校园（第五幕视线撞上一号教学楼，第六幕机位在楼内）',
  rotation: 0, rise: [3.08, 3.88], shot6: null, sun6: null, hidden: true
};
export const DEFAULT = 'r';   // December 2026: the real limb's bearing (was 'b')

/** the composition asked for (?compose=), or the one remembered for this tab, or the default */
export function pickComposition(search = '', storage = null) {
  const q = new URLSearchParams(search).get('compose');
  let id = q && COMPOSITIONS[q] ? q : null;
  if (!id && storage) { try { const s = storage.getItem('haiz.compose'); if (COMPOSITIONS[s]) id = s; } catch { /* storage blocked */ } }
  id = id || DEFAULT;
  if (q && storage) { try { storage.setItem('haiz.compose', id); } catch { /* storage blocked */ } }
  return COMPOSITIONS[id];
}

const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
/**
 * How far the campus stands at scroll progress p, outside chapter 04's own map (0 the plan
 * waits under the water, 1 every building standing in material). Pure.
 *   pinned   the visitor unfolded the campus in 04 and left it standing
 *   walking  the first-person walk (or its map) is on: always standing
 */
export function campusAt(compose, p, { pinned = false, walking = false } = {}) {
  if (walking) return 1;
  // before 04 the six-shot film is V4's own: a campus left standing sinks on the way back to 03
  if (p < 3) return pinned ? smooth((p - 2.55) / 0.45) : 0;
  const r = compose.rise;
  if (!r) return pinned && p < 3.5 ? 1 - smooth((p - 3.05) / 0.4) : 0;
  const rose = smooth((p - r[0]) / (r[1] - r[0]));
  if (!pinned) return rose;
  // composition a keeps 05 V4's own: a standing campus goes down before 05 and comes back with the body
  if (r[0] > 4) return p < 4 ? 1 - smooth((p - 3.05) / 0.5) : rose;
  return 1;
}
