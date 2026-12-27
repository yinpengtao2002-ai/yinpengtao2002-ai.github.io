import { Vector3 } from "three";
import { clamp, smooth } from "./body-pose.js";

// Holding on to the ball. From the moment both gloves have it, the ball belongs
// to the body: it is pulled out of the stretch into the chest, both forearms
// close round it, he folds over it on the turf and stands up with it.
//
// A pose only says how far that has come (`spec.hold`); athlete-rig.js finds
// the ball between chest and gloves once the trunk is where it will be.

const SECURE = { dive: 0.42, jump: 0.54, block: 0.3, smother: 0.34, lunge: 0.42 };

const standing = (kind) => !String(kind).endsWith("dive");

/**
 * Does he keep it? `margin` (see ball-difficulty.js) says whether the ball is
 * one to hold; the distances (m) from its centre to the two palms and the
 * point between them only make sure that both hands really are there.
 */
export function canHold(left, right, middle, margin) {
  return margin >= 0 && Math.max(left, right) < 0.42 && middle < 0.34;
}

/**
 * `h` seconds after the catch. `ball` is where the gloves met it, `moved` how
 * far the hips have come since, `hands` the grip { L, R: {palm, finger} }.
 */
export function holdSpec(h, kind, ball, moved, hands) {
  const time = SECURE[kind] || SECURE.dive;
  return {
    from: new Vector3(ball.x, ball.y, ball.z).add(moved),
    settle: smooth(h / 0.09),
    k: smooth((h - 0.05) / time),
    // From overhead it comes round in front of the face.
    round: kind === "lunge" ? 0.18 : standing(kind) ? 0.1 + 0.26 * smooth((ball.y - 1.25) / 0.45) : 0.22,
    grip: hands,
  };
}

/** Eyes: down to the ball as it comes in (`from`), up again once he stands over it. */
export function eyesOnBall(h, up, from = 0) {
  return smooth((h - from) / 0.2) * (1 - smooth((up - 0.95) / 0.45));
}

/** The squeeze: two short hugs of the ball once he is up, instead of raised fists. */
export function squeeze(r) {
  const beat = (t0, d) => (r <= t0 || r >= t0 + d ? 0 : Math.sin(((r - t0) / d) * Math.PI) ** 2);
  return clamp(beat(1.0, 0.42) + 0.7 * beat(1.42, 0.42), 0, 1);
}
