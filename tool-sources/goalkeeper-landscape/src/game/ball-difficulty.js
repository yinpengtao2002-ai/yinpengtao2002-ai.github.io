// Which balls a keeper keeps. No dice: it depends only on how fast the ball
// is and how far from him it goes, so the same kick always ends the same way.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const CENTRAL = 0.75; // metres either side of him: any ball there is his
const CORNER = 3.2; // full stretch
const FASTEST = 29; // m/s he can hold straight in front of him
const SLOWEST = 14.5; // even in the corner, a ball this slow is held

/** The fastest ball (m/s) that can be held `dx` metres to the side of the keeper, at height `y`. */
export function holdLimit(dx, y) {
  const wide = clamp((Math.abs(dx) - CENTRAL) / (CORNER - CENTRAL), 0, 1);
  const high = clamp((y - 1.75) / 0.6, 0, 1);
  // Hard and low past his boots there is no time to get down with both hands.
  const x = Math.abs(dx);
  const feet = clamp((0.6 - y) / 0.2, 0, 1) * clamp((x - 0.2) / 0.2, 0, 1) * clamp((1.5 - x) / 0.35, 0, 1);
  return Math.max(SLOWEST, FASTEST - (FASTEST - SLOWEST) * wide ** 0.55 - high * 5 - feet * 6);
}

/** m/s in hand: zero or more is a ball to hold, below that one to push away. */
export function holdMargin(dx, y, speed) {
  return holdLimit(dx, y) - speed;
}
