// Who is on the pitch. Every figure has his own hair, face, skin and boots, so
// a taker can be told from the last one at a glance. All invented.
//
// cheer: how he celebrates, see game/reaction-motion.js
// hairStyle: see scripts/toy/hair.mjs; band colours the ones that have one
// face: see toy-paint.js { iris, mouth: grin | smile | smirk | grit, plaster,
//       freckles, warpaint, stern: 0..8 (lowers the brows), brows, beard, goatee }

export const CAST = {
  home: [
    // The star: a wave of a fringe, a plaster on his nose.
    { number: "10", name: "K. 林", cheer: "wings", skin: "#ffcfae", hair: "#5a2c17", boots: "#28c7b7", hairStyle: "wave", face: { iris: "#2f7fd8", plaster: true } },
    // Bleached crop.
    { number: "7", name: "Vega", cheer: "listen", skin: "#d3966a", hair: "#ffd873", boots: "#ff4f7d", hairStyle: "crop", face: { iris: "#3f9e5c", mouth: "smirk", brow: "#7d4d1c", stern: 3 } },
    // One proud crest.
    { number: "9", name: "Adeyo", cheer: "uppercut", skin: "#7a4a30", hair: "#ff5a3c", boots: "#fff8ec", hairStyle: "hawk", face: { iris: "#7a3f16", mouth: "grit", brow: "#241410", stern: 6, warpaint: "#fff8ec" } },
    // Long hair, freckles and a headband.
    { number: "8", name: "Marlowe", cheer: "wings", skin: "#ffd9c0", hair: "#d5612a", boots: "#ffd23f", hairStyle: "mane", band: "#28c7b7", face: { iris: "#3b8f6b", mouth: "smile", freckles: true, brow: "#a5461b" } },
    // Blond giant, hair in a knot.
    { number: "5", name: "Solberg", cheer: "roar", skin: "#ffd6b8", hair: "#f0b64a", boots: "#26314f", hairStyle: "bun", face: { iris: "#4b86c9", mouth: "grit", brow: "#b07a26", beard: "#d99a36", stern: 5, brows: 1.2 } },
  ],
  away: [
    // The villain.
    { number: "9", name: "Diallo", cheer: "statue", skin: "#7a4a30", hair: "#1c1426", boots: "#ffd23f", hairStyle: "curls", band: "#fff8ec", face: { iris: "#a8541c", mouth: "smirk", brow: "#1c1220", stern: 7, brows: 1.15 } },
    { number: "7", name: "Rossi", cheer: "listen", skin: "#efb68d", hair: "#2a1c26", boots: "#fff8ec", hairStyle: "slick", face: { iris: "#5a3a22", mouth: "smirk", goatee: "#2a1c26", stern: 3 } },
    { number: "10", name: "Mbeki", cheer: "uppercut", skin: "#5f3823", hair: "#fff1d6", boots: "#ff4f8b", hairStyle: "crop", face: { iris: "#8a4b1f", brow: "#e9d3a8", warpaint: "#ffd23f" } },
    { number: "4", name: "Ivanov", cheer: "roar", skin: "#ffd2b6", hair: "#7a4a2b", boots: "#28e0b8", hairStyle: "hawk", face: { iris: "#5a7fa8", mouth: "grit", stern: 8, brows: 1.3 } },
    { number: "11", name: "Lindqvist", cheer: "wings", skin: "#ffe0ca", hair: "#8fe3ff", boots: "#ff7a2f", hairStyle: "spikes", face: { iris: "#3b6fd8", brow: "#4a8fb5", freckles: true } },
  ],
  // The keepers: ours is the calm one with the curls, theirs all spikes.
  homeKeeper: { skin: "#a86a45", hair: "#1c1426", hairStyle: "curls", band: "#ffd23f", face: { iris: "#8a4b1f", brow: "#1c1220", mouth: "smile" } },
  awayKeeper: { skin: "#ffcfae", hair: "#35e0c8", hairStyle: "spikes", face: { iris: "#c23a63", brow: "#1f7f78", mouth: "grit", stern: 5, warpaint: "#3a1236" } },
};
