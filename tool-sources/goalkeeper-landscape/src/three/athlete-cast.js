// Who is on the pitch. Every man has his own face, hair, skin and habits of
// dress, so a taker can be told from the last one at a glance. All invented.
//
// cheer: how he celebrates, see game/reaction-motion.js
// face: see athlete-face.js (0 = the base head, +-1 = strong)
// hairStyle: see hair-groom.js; hairTip lightens the ends
// beard: { length (m, 0 = painted only), density, shape, shade 0..1 }
// extras: band, sleeves (compression, long), tattoo ("left"|"right"|"both"),
//         tape (wrists), armband, undersocks colour is part of the kit

export const CAST = {
  home: [
    // The star: swept-back hair, inked arm, captain.
    { number: "10", name: "K. 林", cheer: "wings", skin: "#d8a27a", hair: "#2a1a10", hairTip: "#6b4425", boots: "#35f0c4", hairStyle: "quiff", seed: 3,
      face: { jaw: 0.35, chin: 0.45, cheek: 0.6, nose: 0.1, brow: 0.3, eyes: -0.15, eyeTilt: 0.35, earsIn: 0.5 },
      beard: { shade: 0.34, length: 0, density: 1 }, brows: { weight: 1, arch: 0.3 }, tattoo: "left", armband: true, tape: "right" },
    // Bleached buzz cut.
    { number: "7", name: "Vega", cheer: "listen", skin: "#b9825a", hair: "#c9b184", hairTip: "#f3e6c0", browColor: "#3a281a", boots: "#ff5a36", hairStyle: "buzz", seed: 11,
      face: { jaw: 0.1, chin: 0.2, cheek: 1, nose: 0.35, noseWidth: 0.25, brow: 0.1, lips: 0.6, length: 0.25, earsIn: 0.2 },
      beard: { shade: 0.12, length: 0, density: 1 }, brows: { weight: 0.9, arch: 0.8 }, tattoo: "both", tape: "both" },
    // Curls between shaved sides.
    { number: "9", name: "Adeyo", cheer: "uppercut", skin: "#6b412a", hair: "#0d0907", hairTip: "#2a1a10", boots: "#f6f4ee", hairStyle: "hawk", seed: 5,
      face: { jaw: 0.6, chin: 0.25, cheek: 0.5, noseWidth: 1.1, nose: -0.25, lips: 1.1, brow: 0.5, eyes: -0.05, neck: 1 },
      beard: { shade: 0.5, length: 0.0032, density: 0.9 }, brows: { weight: 1.1 }, sleeves: true },
    // A mane and a headband.
    { number: "8", name: "Marlowe", cheer: "wings", skin: "#ecc3a0", hair: "#6a4526", hairTip: "#b98548", boots: "#ffd53d", hairStyle: "mane", seed: 21,
      face: { jaw: -0.35, chin: -0.1, cheek: 0.35, nose: 0.45, eyes: 0.3, length: 0.35, lips: 0.2, earsIn: 0.4 },
      brows: { weight: 0.95, arch: 0.2 }, band: { color: "#f3c65a", width: 0.012, over: 0.0085 } },
    // Blond giant, hair in a knot.
    { number: "5", name: "Solberg", cheer: "roar", skin: "#efc9ab", hair: "#a87a3e", hairTip: "#e6c383", browColor: "#8a6636", boots: "#101319", hairStyle: "bun", seed: 9,
      face: { jaw: 0.9, chin: 0.8, cheek: 0.3, nose: 0.25, brow: 0.9, eyes: -0.35, length: 0.3, neck: 1.2 },
      beard: { shade: 0.3, length: 0.0062, density: 1 }, brows: { weight: 1.15 }, sleeves: true },
  ],
  away: [
    // The villain: tight curls, trimmed beard, taped wrists.
    { number: "9", name: "Diallo", cheer: "statue", skin: "#7c4c31", hair: "#0c0806", hairTip: "#1c120c", boots: "#ffd53d", hairStyle: "curls", seed: 4,
      face: { jaw: 0.5, chin: 0.35, cheek: 0.75, noseWidth: 0.8, nose: -0.05, lips: 0.9, brow: 0.6, eyeTilt: 0.45, neck: 0.8 },
      beard: { shade: 0.55, length: 0.0042, density: 1 }, brows: { weight: 1.05, arch: -0.3 }, tape: "both", armband: true },
    { number: "7", name: "Rossi", cheer: "listen", skin: "#dba883", hair: "#1b120c", hairTip: "#33231a", boots: "#f6f4ee", hairStyle: "slick", seed: 13,
      face: { jaw: 0.2, chin: 0.5, cheek: 0.45, nose: 0.8, brow: 0.35, length: 0.25, eyes: -0.1 },
      beard: { shade: 0.5, length: 0.0052, density: 1 }, brows: { weight: 1.2, arch: -0.2 }, tattoo: "right" },
    { number: "10", name: "Mbeki", cheer: "uppercut", skin: "#55341f", hair: "#0c0806", hairTip: "#1c120c", boots: "#ff4f8b", hairStyle: "braids", seed: 8,
      face: { jaw: -0.1, chin: 0.1, cheek: 1, noseWidth: 0.9, lips: 1, eyes: 0.15, eyeTilt: 0.5, length: 0.1 },
      beard: { shade: 0.25, length: 0.004, density: 0.35, shape: "goatee" }, brows: { weight: 0.95, arch: 0.5 }, sleeves: true },
    { number: "4", name: "Ivanov", cheer: "roar", skin: "#e3b797", hair: "#5b4029", hairTip: "#7d5b3a", boots: "#28e0b8", hairStyle: "crop", seed: 17,
      face: { jaw: 1, chin: 0.6, cheek: -0.2, nose: 0.4, brow: 1, eyes: -0.4, neck: 1.4 },
      beard: { shade: 0.42, length: 0.0025, density: 0.9 }, brows: { weight: 1.25, arch: -0.6 }, tape: "left" },
    { number: "11", name: "Lindqvist", cheer: "wings", skin: "#f2cdb0", hair: "#b98d4c", hairTip: "#f0d391", browColor: "#94703c", boots: "#ff7a2f", hairStyle: "waves", seed: 31,
      face: { jaw: -0.3, chin: 0.15, cheek: 0.55, nose: 0.2, eyes: 0.25, lips: 0.35, length: 0.15 },
      brows: { weight: 0.85, arch: 0.4 }, tattoo: "right" },
  ],
  // The keepers: ours is the calm one, theirs fills the goal.
  homeKeeper: { skin: "#d49d75", hair: "#17100c", hairTip: "#3a271b", hairStyle: "crop", seed: 6,
    face: { jaw: 0.45, chin: 0.5, cheek: 0.7, nose: 0.15, brow: 0.35, eyes: -0.05, eyeTilt: 0.3, earsIn: 0.4 },
    beard: { shade: 0.26, length: 0, density: 1 }, brows: { weight: 1.05, arch: 0.1 } },
  awayKeeper: { skin: "#8f5b3c", hair: "#0e0a08", hairTip: "#4a2f1c", hairStyle: "locs", seed: 2,
    face: { jaw: 0.9, chin: 0.5, cheek: 0.4, noseWidth: 0.6, brow: 0.9, lips: 0.6, eyes: -0.2, neck: 1.3 },
    beard: { shade: 0.6, length: 0.0075, density: 1.1 }, brows: { weight: 1.15, arch: -0.4 }, band: { color: "#f4f1e8", width: 0.016, over: 0.0052 } },
};
