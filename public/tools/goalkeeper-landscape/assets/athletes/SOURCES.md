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
- The strike, the dives and the other saves are our own joint-by-joint animation
  (`src/game/strike-motion.js`, `dive-motion.js`, `stand-save-motion.js`).
