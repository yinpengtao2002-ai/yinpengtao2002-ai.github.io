import { SPOT } from "./penalty-kick.js";

// The spot the player's penalty is struck from. Shooting itself lives in
// penalty-kick.js: direction + power + timing, never a picked target point.
export const PENALTY_SPOT = Object.freeze({ x: SPOT.x, y: SPOT.y, z: SPOT.z });
