// Picture quality that follows the machine. A first guess comes from the name of
// the graphics chip; the governor then watches real frame times and steps down
// until play is smooth, and the result is remembered for the next visit.

// `pixels` caps the drawn picture, `minRatio` lets it go below one pixel per CSS pixel.
export const QUALITY_TIERS = [
  { name: "high", pixels: 3_200_000, minRatio: 1, samples: 4, lens: true, bloom: true, smaa: true, shadow: 2048, hairShadow: true, takerCam: true, figures: true },
  { name: "balanced", pixels: 2_000_000, minRatio: 0.75, samples: 4, lens: true, bloom: true, smaa: false, shadow: 2048, hairShadow: true, takerCam: true, figures: true },
  { name: "light", pixels: 1_300_000, minRatio: 0.6, samples: 2, lens: false, bloom: false, smaa: false, shadow: 1024, hairShadow: false, takerCam: false, figures: false },
  { name: "low", pixels: 700_000, minRatio: 0.4, samples: 0, lens: false, bloom: false, smaa: true, shadow: 1024, hairShadow: false, takerCam: false, figures: false },
  { name: "minimum", pixels: 300_000, minRatio: 0.25, samples: 0, lens: false, bloom: false, smaa: false, shadow: 512, hairShadow: false, takerCam: false, figures: false },
];
const LAST = QUALITY_TIERS.length - 1;
// From this tier on a page load also builds simpler lights, cloth and hair.
export const LEAN_FROM = 2;

const STORAGE_KEY = "goalkeeper-render-tier-v1";
const REMEMBER_MS = 14 * 24 * 3600 * 1000;

export function guessTier(gpu = "") {
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu)) return LAST;
  // Discrete cards and Apple's desktop chips.
  if (/nvidia|geforce|quadro|radeon (rx|pro)|apple m\d/i.test(gpu)) return 0;
  if (/intel|iris|uhd|hd graphics|radeon|amd|mali|adreno|powervr/i.test(gpu)) return LEAN_FROM;
  return 1;
}

export function readGpuName(gl) {
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
  } catch {
    return "";
  }
}

export function readStartTier(windowRef, gpu, now = Date.now()) {
  const asked = new URLSearchParams(windowRef?.location?.search || "").get("quality");
  const fixed = QUALITY_TIERS.findIndex((t) => t.name === asked);
  if (fixed >= 0) return { tier: fixed, fixed: true, ceiling: fixed };
  const guess = guessTier(gpu);
  try {
    const saved = JSON.parse(windowRef?.localStorage?.getItem(STORAGE_KEY) || "null");
    if (saved && saved.gpu === gpu && now - saved.at < REMEMBER_MS && QUALITY_TIERS[saved.tier] && QUALITY_TIERS[saved.ceiling]) {
      return { tier: saved.tier, fixed: false, ceiling: saved.ceiling };
    }
  } catch {
    // Without storage every visit simply starts from the guess.
  }
  return { tier: guess, fixed: false, ceiling: 0 };
}

const WINDOW_SECONDS = 0.8;
const SETTLE_SECONDS = 0.5;
const SMOOTH_FRAME = 1 / 48;

// Feed it real frame times during play. `onChange(tier)` applies a new tier.
export function createQualityGovernor({ start, windowRef, gpu = "", onChange }) {
  let { tier, ceiling } = start;
  let settle = SETTLE_SECONDS, frames = [], sum = 0, smoothWindows = 0;
  let before = null; // frame time that caused the last step down
  let locked = start.fixed;

  function remember() {
    if (start.fixed) return;
    try {
      windowRef?.localStorage?.setItem(STORAGE_KEY, JSON.stringify({ tier, ceiling, gpu, at: Date.now() }));
    } catch {
      // The choice still holds for this visit.
    }
  }
  function move(next) {
    tier = next;
    settle = SETTLE_SECONDS;
    smoothWindows = 0;
    remember();
    onChange(tier);
  }
  function judge(frame) {
    if (before && before.frame < 0.045 && frame > before.frame * 0.93) {
      // A lighter picture did not help: the display or the processor sets the
      // pace, so give the better picture back and leave it there.
      const back = before.tier;
      before = null;
      locked = true;
      return move(back);
    }
    if (frame <= SMOOTH_FRAME) {
      before = null;
      smoothWindows++;
      return;
    }
    smoothWindows = 0;
    if (tier >= LAST) return;
    before = { frame, tier };
    const next = Math.min(LAST, tier + (frame > 0.09 ? 3 : frame > 0.045 ? 2 : 1));
    ceiling = Math.max(ceiling, tier + 1);
    move(next);
  }
  return {
    get tier() { return tier; },
    frame(seconds) {
      if (locked || !(seconds > 0) || seconds > 3) return;
      if (settle > 0) { settle -= seconds; return; }
      frames.push(seconds);
      sum += seconds;
      if (sum < WINDOW_SECONDS || frames.length < 3) return;
      // Single hitches (loading, garbage collection) are not a slow machine.
      frames.sort((a, b) => a - b);
      const kept = frames.slice(0, Math.max(1, Math.ceil(frames.length * 0.85)));
      const mean = kept.reduce((a, b) => a + b, 0) / kept.length;
      frames = [];
      sum = 0;
      judge(mean);
    },
    // Between rounds a machine with time to spare may try one step better.
    roundStart() {
      frames = [];
      sum = 0;
      settle = SETTLE_SECONDS;
      if (!locked && smoothWindows >= 12 && tier > ceiling) move(tier - 1);
      smoothWindows = 0;
    },
  };
}
