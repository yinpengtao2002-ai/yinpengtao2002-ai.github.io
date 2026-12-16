# Athlete assets

- `athlete.gltf` / `athlete.bin`: "Superhero Male" from **Universal Base Characters** by Quaternius
  (https://quaternius.com/packs/universalbasecharacters.html), CC0 1.0 Universal.
- `player.mesh` / `keeper.mesh`: our own kits, boots, gloves and hairstyles, designed and fitted to
  that body by `scripts/build-athletes.mjs` (run it again after changing a design). The sponsor
  "NOVAR" and the crest are invented.
- Body, eyebrow and eye textures are downscaled JPEG/PNG conversions of the pack's textures.
- Motion capture (`src/game/mocap-clips.js`): Idle, Walk, Jog and Sprint loops from the
  **Universal Animation Library** by Quaternius, CC0 1.0 Universal, baked onto the athlete rig
  with `scripts/bake-mocap.py`.

- Soccer kick motion capture (`src/game/soccer-mocap-clips.js`): **Free mocap pack 05: Soccer**
  by Anderson Rohr (https://andersonrohr.gumroad.com/l/mocap_pack5), Rokoko Default FBX retargeted
  onto the athlete rig with `scripts/bake-soccer-mocap.mjs`. Free for personal and commercial use
  (do not redistribute the pack as a standalone product). Strikes use:

  | shotType | clip | striking foot |
  | --- | --- | --- |
  | side-foot | 08_Side_Foot_Kick | right |
  | drive (power < 0.82) | 09_Power_Kick | left (mirrored for right-footers) |
  | drive (power ≥ 0.82) | 11_Penalty_Kick_02 | right |
  | chip | 10_Penalty_Kick_01 | right |

  The striking foot, contact frame and swing direction are measured from the clips in
  `src/game/mocap.js`. The pack's three keeper clips are a side hop, a standing parry and a
  scoop, not dives, so keeper saves stay on the authored dive motion.
