// The advertising boards round the pitch: one list for the eye and for the ball.
const GOAL_LINE_Z = 4.65;
const FAR_LINE_Z = GOAL_LINE_Z - 105;

export const BOARD_HEIGHT = 0.92;
export const BOARD_DEPTH = 0.16;
export const BOARD_BOUNCE = 0.5; // share of its speed a ball keeps

// `yaw` turns the printed face (+Z) towards the pitch.
export const BOARDS = Object.freeze([
  { x: 0, z: GOAL_LINE_Z + 7.4, length: 44, yaw: Math.PI },
  { x: -30, z: GOAL_LINE_Z + 6.4, length: 16, yaw: Math.PI - 0.25 },
  { x: 30, z: GOAL_LINE_Z + 6.4, length: 16, yaw: Math.PI + 0.25 },
  { x: 0, z: FAR_LINE_Z - 4.5, length: 60, yaw: 0 },
  // The long sides run as separate boards so their pages flip out of step.
  ...[-1, 1].flatMap((s) => [0, 1, 2, 3].map((k) => ({ x: s * 37.5, z: GOAL_LINE_Z - 13.5 - k * 27, length: 26.6, yaw: (-s * Math.PI) / 2 }))),
].map(Object.freeze));

/**
 * A ball going from `previous` to `position`: where and how it leaves the board
 * it ran into, or null. Either face stops it; over the top it flies on.
 */
export function bounceOffBoard(previous, position, velocity, radius) {
  if (Math.min(previous.y, position.y) > BOARD_HEIGHT + radius) return null;
  for (const board of BOARDS) {
    const nx = Math.sin(board.yaw);
    const nz = Math.cos(board.yaw);
    const reach = BOARD_DEPTH / 2 + radius;
    const before = (previous.x - board.x) * nx + (previous.z - board.z) * nz;
    const after = (position.x - board.x) * nx + (position.z - board.z) * nz;
    const face = before >= 0 ? 1 : -1;
    if (after * face >= reach) continue;
    const along = (position.x - board.x) * nz - (position.z - board.z) * nx;
    if (Math.abs(along) > board.length / 2 + radius) continue;
    const into = (velocity.x * nx + velocity.z * nz) * face;
    if (into >= 0) continue;
    const push = reach - after * face;
    const kick = -(1 + BOARD_BOUNCE) * into * face;
    return {
      position: { x: position.x + nx * push * face, y: position.y, z: position.z + nz * push * face },
      velocity: { x: (velocity.x + nx * kick) * 0.92, y: velocity.y * 0.9, z: (velocity.z + nz * kick) * 0.92 },
      speed: -into,
    };
  }
  return null;
}
