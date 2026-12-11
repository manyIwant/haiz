# The walker (05 → 06 and the walk)

`student_hero_lod0.glb` and `student_hero_lod1.glb` are copied unchanged from
`experiment/living-character-r3` (PR #122, `living-character/assets/characters/student_hero/`):
the HAIZ student built in Blender 5.2 by `living-character/pipeline/blender/build_master_characters.py`
(master: `HAIZ_Living_Character_Master.blend`), 38-bone `HAIZ_LivingRig_v3`, Meshopt geometry and
WebP textures. An original HAIZ character; no third-party character is copied. The motion pack of
that branch (Quaternius UAL1 CC0 / CMU) is **not** used here: the pose comes from
`lanren/world/skeleton.js` (rigged.js).

LOD0 (1.9 MB) is loaded on desktops and tablets, LOD1 (1.0 MB) on small touch screens.
`?walker=block` keeps the earlier building-block figure (lanren/world/body.js), which is also
the fallback if the model cannot load.
