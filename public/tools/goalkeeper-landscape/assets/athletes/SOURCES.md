# Athlete assets

- `athlete.gltf` / `athlete.bin`: "Superhero Male" from **Universal Base Characters** by Quaternius
  (https://quaternius.com/packs/universalbasecharacters.html), CC0 1.0 Universal.
- `hair_*.gltf` / `.bin` and hair textures: hairstyles from the same pack, CC0 1.0 Universal.
- Body, hair and eye textures are downscaled JPEG/PNG conversions of the pack's textures.
- Motion capture (`src/game/mocap-clips.js`): Idle, Walk, Jog and Sprint loops from the
  **Universal Animation Library** by Quaternius, CC0 1.0 Universal, baked onto the athlete rig
  with `scripts/bake-mocap.py`.

- Soccer kick & save motion capture (src/game/soccer-mocap-clips.js): **Free mocap pack 05: Soccer**
  by Anderson Rohr (https://andersonrohr.gumroad.com/l/mocap_pack5), Rokoko Default FBX retargeted
  onto the athlete rig with scripts/bake-soccer-mocap.mjs. Free for personal and commercial use
  (do not redistribute the pack as a standalone product). Clip to kind mapping:

  | kind / shotType | clip |
  | --- | --- |
  | side-foot | 08_Side_Foot_Kick |
  | drive (power < 0.82) | 09_Power_Kick |
  | drive (power ≥ 0.82) | 11_Penalty_Kick_02 |
  | chip | 10_Penalty_Kick_01 |
  | dive / jump / block | 15_Goalkeeper_Save_01 |
  | low-dive / smother | 16_Goalkeeper_Save_02 |
  | high-dive | 17_Goalkeeper_Save_03 |

  Runtime shotTypes are only side-foot / drive / chip. Pack clip 11 is wired to
  hard drives (not a separate "penalty" shotType) so gameplay mapping stays intact.
