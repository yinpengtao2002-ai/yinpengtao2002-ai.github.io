// The match characters are vinyl figures: a big head on a short, sturdy body,
// about 2.7 heads tall. This is that body in numbers, shared by the sculptor
// (scripts/toy), the rig, the colliders and the replays.
//
// Sculpting happens in figure units; the figure stands FIGURE_TALL of them
// high and is scaled to BASE_HEIGHT metres.

export const BASE_HEIGHT = 1.81;
export const FIGURE_TALL = 1.131;
export const UNIT = BASE_HEIGHT / FIGURE_TALL;

/** Joint centres of the standing figure, arms hanging, in figure units. */
export const FIGURE = {
  pelvis: 0.37, spine: 0.435, chest: 0.53,
  neck: [0, 0.665, 0], head: [0, 0.7, 0],
  clav: [0.025, 0.655, 0], shoulder: [0.13, 0.632, 0], upper: 0.135, fore: 0.12,
  hip: [0.068, 0.368, 0], knee: 0.212, ankle: 0.062,
};

const F = FIGURE;
const m = (...v) => v.map((x) => x * UNIT);
/** Joint offsets from their parents, metres at BASE_HEIGHT. */
export const BIND = {
  pelvis: m(0, F.pelvis, 0),
  spine: m(0, F.spine - F.pelvis, 0),
  chest: m(0, F.chest - F.spine, 0),
  neck: m(0, F.neck[1] - F.chest, 0),
  head: m(0, F.head[1] - F.neck[1], 0),
  clav: m(F.clav[0], F.clav[1] - F.chest, 0),
  shoulder: m(F.shoulder[0] - F.clav[0], F.shoulder[1] - F.clav[1], 0),
  elbow: m(0, -F.upper, 0),
  wrist: m(0, -F.fore, 0),
  hip: m(F.hip[0], F.hip[1] - F.pelvis, 0),
  knee: m(0, F.knee - F.hip[1], 0),
  ankle: m(0, F.ankle - F.knee, 0),
};

// Short arms and legs reach like a cartoon's: past their length they stretch.
export const STRETCH = { arm: 1.5, leg: 1.3 };

export const ARM_OUT = 0.7; // the arms are held out by this angle while sculpting
export const BONES = ["pelvis", "spine", "chest", "neck", "head", "clavL", "shoulderL", "elbowL", "wristL", "clavR", "shoulderR", "elbowR", "wristR", "hipL", "kneeL", "ankleL", "hipR", "kneeR", "ankleR"];
export const REGION = { skin: 0, shirt: 1, trim: 2, shorts: 3, sock: 4, boot: 5, sole: 6, hair: 7, glove: 8, band: 9 };
export const HAIR_STYLES = ["wave", "curls", "crop", "hawk", "mane", "bun", "slick", "spikes"];
