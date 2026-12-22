# Athlete assets

- `figure.mesh`: the players and keepers as vinyl toy figures, with eight hairstyles. Our own
  design, sculpted in code by `scripts/toy` (`node scripts/toy/build.mjs`, about half a minute;
  run it again after changing a shape). Faces, kits and numbers are painted at run time by
  `src/three/toy-paint.js`; who wears what is in `src/three/athlete-cast.js`.
- Motion capture (`src/game/mocap-clips.js`): Idle, Walk, Jog and Sprint loops from the
  **Universal Animation Library** by Quaternius, CC0 1.0 Universal, baked onto the athlete rig
  with `scripts/bake-mocap.py`.
- The strike, the dives and the other saves are our own joint-by-joint animation
  (`src/game/strike-motion.js`, `dive-motion.js`, `stand-save-motion.js`).
