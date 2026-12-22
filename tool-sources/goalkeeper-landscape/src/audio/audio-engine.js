const SAMPLE_ASSETS = {
  shot: {
    url: "/tools/goalkeeper-landscape/audio/mixkit-soccer-ball-kick-2099.wav",
    gain: 0.42,
    playbackRate: 1.05,
  },
  save: {
    url: "/tools/goalkeeper-landscape/audio/mixkit-hitting-soccer-ball-2112.wav",
    gain: 0.5,
    playbackRate: 0.92,
  },
  catch: {
    url: "/tools/goalkeeper-landscape/audio/mixkit-hitting-soccer-ball-2112.wav",
    gain: 0.42,
    playbackRate: 0.78,
  },
  frame: {
    url: "/tools/goalkeeper-landscape/audio/mixkit-hitting-soccer-ball-2112.wav",
    gain: 0.46,
    playbackRate: 1.18,
  },
  goal: {
    url: "/tools/goalkeeper-landscape/audio/mixkit-basketball-ball-hitting-net-2084.wav",
    gain: 0.48,
    playbackRate: 0.82,
  },
};

// The only sound under play: a stadium murmur meant to be felt rather than
// noticed. A kick peaks near a gain of 0.4; the murmur stays far below it.
const AMBIENCE_PROFILE = {
  gain: 0.03,
  swell: {
    goal: { gain: 0.12, hold: 1.8, pitch: 900 },
    save: { gain: 0.09, hold: 1.3, pitch: 820 },
    miss: { gain: 0.06, hold: 0.9, pitch: 430 },
  },
  pitch: 720,
  loopSeconds: 8,
  seamSeconds: 0.5,
};

const SYNTH_PROFILE = {
  shot: { frequency: 120, endFrequency: 65, duration: 0.1, gain: 0.08, type: "sine" },
  save: { frequency: 260, endFrequency: 150, duration: 0.16, gain: 0.14, type: "square" },
  catch: { frequency: 190, endFrequency: 90, duration: 0.13, gain: 0.1, type: "triangle" },
  frame: { frequency: 340, endFrequency: 190, duration: 0.12, gain: 0.11, type: "square" },
  goal: { frequency: 82, endFrequency: 42, duration: 0.28, gain: 0.1, type: "triangle" },
  court: { frequency: 95, endFrequency: 58, duration: 0.11, gain: 0.04, type: "sawtooth" },
  tick: { frequency: 180, endFrequency: 110, duration: 0.08, gain: 0.06, type: "sine" },
};

export const MATCHDAY_AUDIO_EVENT_LAYER = "matchday-audio-event-layer";

const AUDIO_EVENT_PLANS = {
  "clean-save": [
    { name: "tick", delay: 0.035, gainScale: 0.42, playbackRateOffset: 0.08, layer: MATCHDAY_AUDIO_EVENT_LAYER, marker: "clean-save-audio-cue" },
  ],
  "frame-rattle": [
    { name: "tick", delay: 0.05, gainScale: 0.32, playbackRateOffset: -0.12, layer: MATCHDAY_AUDIO_EVENT_LAYER, marker: "frame-rattle-audio-cue" },
  ],
  "goal-net": [
    { name: "tick", delay: 0.09, gainScale: 0.3, playbackRateOffset: -0.08, layer: MATCHDAY_AUDIO_EVENT_LAYER, marker: "goal-net-audio-cue" },
  ],
  "court-skid": [
    { name: "court", delay: 0, gainScale: 0.48, layer: MATCHDAY_AUDIO_EVENT_LAYER, marker: "court-skid-audio-cue" },
    { name: "tick", delay: 0.038, gainScale: 0.18, playbackRateOffset: -0.18 },
  ],
  "save-streak": [
    { name: "tick", delay: 0.04, gainScale: 0.62, playbackRateOffset: 0.06, layer: MATCHDAY_AUDIO_EVENT_LAYER, marker: "save-streak-audio-cue" },
  ],
  "danger-goal": [
    { name: "tick", delay: 0.08, gainScale: 0.46, playbackRateOffset: -0.14, layer: MATCHDAY_AUDIO_EVENT_LAYER, marker: "danger-goal-audio-cue" },
  ],
  "round-end": [
    { name: "frame", delay: 0, gainScale: 0.36, playbackRateOffset: -0.16, layer: MATCHDAY_AUDIO_EVENT_LAYER, marker: "round-end-audio-cue" },
    { name: "tick", delay: 0.12, gainScale: 0.45, playbackRateOffset: 0 },
  ],
  "penalty-team-goal": [
    { name: "tick", delay: 0, gainScale: 0.72, playbackRateOffset: 0.18, layer: MATCHDAY_AUDIO_EVENT_LAYER, marker: "penalty-team-goal-audio-cue" },
    { name: "save", delay: 0.085, gainScale: 0.28, playbackRateOffset: 0.16 },
  ],
  "penalty-team-miss": [
    { name: "frame", delay: 0, gainScale: 0.28, playbackRateOffset: -0.22, layer: MATCHDAY_AUDIO_EVENT_LAYER, marker: "penalty-team-miss-audio-cue" },
  ],
};

const HAPTIC_PATTERNS = {
  shot: [8],
  save: [16],
  catch: [12],
  "clean-save": [16],
  frame: [24, 32, 16],
  "frame-rattle": [24, 32, 16],
  goal: [42, 35, 58],
  "goal-net": [42, 35, 58],
  "court-skid": [9],
  "danger-goal": [48, 35, 82],
  "save-streak": [16, 30, 16],
  "round-end": [32, 42, 32],
  "penalty-team-goal": [14, 22, 14],
  "penalty-team-miss": [22],
};

export function getSoundAssetManifest() {
  return { ...SAMPLE_ASSETS };
}

export function getAmbienceProfile() {
  return structuredClone(AMBIENCE_PROFILE);
}

// Brownish noise with slow swells reads as a distant crowd. The tail is blended
// into the head and the swells complete whole cycles, so the loop has no seam.
export function fillCrowdLoop(data, rate, channel = 0, random = Math.random) {
  var length = data.length;
  var seam = Math.min(length >> 1, Math.floor(AMBIENCE_PROFILE.seamSeconds * rate));
  var noise = new Float32Array(length + seam);
  var last = 0;
  for (var i = 0; i < noise.length; i += 1) {
    last = (last + 0.02 * (random() * 2 - 1)) / 1.02;
    noise[i] = last * 3.2;
  }
  for (var n = 0; n < length; n += 1) {
    var value = noise[n];
    if (n < seam) {
      var mix = (n / seam) * Math.PI * 0.5;
      value = value * Math.sin(mix) + noise[length + n] * Math.cos(mix);
    }
    data[n] = value * (0.7 + 0.3 * Math.sin((n / length) * Math.PI * 2 * (2 + channel)));
  }
}

export function getAudioEventPlan(eventName) {
  return (AUDIO_EVENT_PLANS[eventName] || []).map((cue) => ({ ...cue }));
}

export function getHapticPattern(eventName) {
  return [...(HAPTIC_PATTERNS[eventName] || [])];
}

export function createAudioEngine(root = window) {
  var AudioContextCtor = root.AudioContext || root.webkitAudioContext;
  var context = null;
  var enabled = true;
  var unlocked = false;
  var sampleBuffers = {};
  var samplePromises = {};
  var failedSamples = new Set();
  var ambienceWanted = false;
  var paused = false;
  var disposed = false;
  var contextUnavailable = false;
  var pendingCues = new Set();
  var loads = new AbortController();
  var crowd = null;

  // Optional: skipped if the browser lacks a piece of the API.
  function startCrowd(ctx) {
    if (crowd) return true;
    if (!ctx?.createBuffer || !ctx.createBufferSource || !ctx.createBiquadFilter || !ctx.createGain) return false;
    try {
      var rate = ctx.sampleRate || 44100;
      var buffer = ctx.createBuffer(2, Math.floor(AMBIENCE_PROFILE.loopSeconds * rate), rate);
      for (var channel = 0; channel < 2; channel += 1) fillCrowdLoop(buffer.getChannelData(channel), rate, channel);
      var source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      var band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = AMBIENCE_PROFILE.pitch;
      band.Q.value = 0.55;
      var gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(band);
      band.connect(gain);
      gain.connect(ctx.destination);
      source.start(ctx.currentTime || 0);
      crowd = { source, band, gain };
      syncCrowdGain();
      return true;
    } catch {
      crowd = null;
      return false;
    }
  }

  function syncCrowdGain() {
    if (!crowd || !context) return;
    var now = context.currentTime || 0;
    var value = enabled && !paused && ambienceWanted ? AMBIENCE_PROFILE.gain : 0;
    try {
      crowd.gain.gain.cancelScheduledValues?.(now);
      crowd.gain.gain.setTargetAtTime?.(value, now, 0.25);
    } catch { /* Audio is optional. */ }
  }

  function swellCrowd({ gain: peak, hold, pitch }) {
    if (!crowd || !context || !enabled || paused) return;
    var now = context.currentTime || 0;
    try {
      var g = crowd.gain.gain;
      g.cancelScheduledValues?.(now);
      g.setTargetAtTime?.(peak, now, 0.08);
      g.setTargetAtTime?.(AMBIENCE_PROFILE.gain, now + hold, 0.9);
      crowd.band.frequency.setTargetAtTime?.(pitch, now, 0.1);
      crowd.band.frequency.setTargetAtTime?.(AMBIENCE_PROFILE.pitch, now + hold, 0.9);
    } catch { /* Audio is optional. */ }
  }

  function stopCrowd() {
    var current = crowd;
    crowd = null;
    if (!current) return;
    var now = context?.currentTime || 0;
    try {
      current.gain.gain.cancelScheduledValues?.(now);
      current.gain.gain.setTargetAtTime?.(0, now, 0.3);
      current.source.stop(now + 1.5);
    } catch { /* already stopped */ }
  }

  function getContext() {
    if (disposed || !enabled || !AudioContextCtor || contextUnavailable) return null;
    if (!context) {
      try { context = new AudioContextCtor(); }
      catch { contextUnavailable = true; return null; }
    }
    return context;
  }

  function setAudioParam(param, value, time) {
    if (!param) return;
    if (param.setValueAtTime) {
      param.setValueAtTime(value, time);
    } else {
      param.value = value;
    }
  }

  function resumeContext(ctx) {
    if (!ctx?.resume || (ctx.state !== "suspended" && ctx.state !== "interrupted")) return;
    try { ctx.resume()?.catch?.(() => undefined); } catch { /* Audio is optional. */ }
  }

  function unlockContext(ctx) {
    if (!ctx) return;
    resumeContext(ctx);
    if (unlocked) return;

    try {
      if (!ctx.createOscillator || !ctx.createGain) return;
      var now = ctx.currentTime || 0;
      var oscillator = ctx.createOscillator();
      var gain = ctx.createGain();
      oscillator.type = "sine";
      setAudioParam(oscillator.frequency, 20, now);
      setAudioParam(gain.gain, 0.0001, now);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.025);
      unlocked = true;
    } catch {
      // Some browsers reject synthetic unlock sounds; gameplay samples still try to play normally.
    }
  }

  function prime() {
    var ctx = getContext();
    unlockContext(ctx);
    // Retry a transient download on the next gesture, not on every shot.
    for (const url of failedSamples) delete samplePromises[url];
    failedSamples.clear();
    return preload();
  }

  function getFetcher() {
    if (root.fetch) return root.fetch.bind(root);
    if (typeof fetch !== "undefined") return fetch;
    return null;
  }

  function loadSample(name) {
    var asset = SAMPLE_ASSETS[name];
    var ctx = getContext();
    var fetcher = getFetcher();
    if (!asset || !ctx || !fetcher || !ctx.decodeAudioData) return Promise.resolve(null);
    if (sampleBuffers[asset.url]) return Promise.resolve(sampleBuffers[asset.url]);
    if (samplePromises[asset.url]) return samplePromises[asset.url];

    samplePromises[asset.url] = fetcher(asset.url, {signal:loads.signal})
      .then((response) => {
        if (!response || !response.ok) return null;
        return response.arrayBuffer();
      })
      .then((arrayBuffer) => {
        if (!arrayBuffer || disposed) return null;
        return ctx.decodeAudioData(arrayBuffer);
      })
      .then((buffer) => {
        if (!disposed) sampleBuffers[asset.url] = buffer;
        return buffer;
      })
      .catch(() => null)
      .then(buffer => { if (!buffer && !disposed) failedSamples.add(asset.url); return buffer; });
    return samplePromises[asset.url];
  }

  function preload() {
    if (!getContext()) return Promise.resolve();
    return Promise.all(Object.keys(SAMPLE_ASSETS).map(loadSample)).then(() => undefined);
  }

  function startAmbience() {
    if (disposed) return false;
    ambienceWanted = true;
    var ctx = getContext();
    if (!ctx) return false;
    resumeContext(ctx);
    if (!startCrowd(ctx)) return false;
    syncCrowdGain();
    return true;
  }

  function setPaused(value) {
    paused = Boolean(value);
    if (paused) cancelCues();
    syncCrowdGain();
  }

  function stopAmbience() {
    ambienceWanted = false;
    stopCrowd();
  }

  function getAmbienceStatus() {
    if (!AudioContextCtor || contextUnavailable || disposed) return "unavailable";
    if (!ambienceWanted) return "stopped";
    if (!enabled || paused) return "paused";
    return crowd ? "playing" : "unavailable";
  }

  function playSample(name, ctx, modifiers = {}) {
    var asset = SAMPLE_ASSETS[name];
    var buffer = sampleBuffers[asset?.url];
    if (!asset || !buffer || !ctx.createBufferSource) return false;
    var source = ctx.createBufferSource();
    var gain = ctx.createGain();
    source.buffer = buffer;
    var playbackRate = Math.max(0.2, (asset.playbackRate || 1) + (modifiers.playbackRateOffset || 0));
    if (source.playbackRate?.setValueAtTime) {
      source.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);
    } else if (source.playbackRate) {
      source.playbackRate.value = playbackRate;
    }
    gain.gain.setValueAtTime((asset.gain || 0.35) * (modifiers.gainScale ?? 1), ctx.currentTime);
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(ctx.currentTime);
    unlocked = true;
    return true;
  }

  function playFallback(name, ctx, modifiers = {}) {
    var profile = SYNTH_PROFILE[name];
    if (!profile || !ctx || !ctx.createOscillator) return;
    var now = ctx.currentTime;
    var oscillator = ctx.createOscillator();
    var gain = ctx.createGain();
    oscillator.type = profile.type;
    oscillator.frequency.setValueAtTime(profile.frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, profile.endFrequency), now + profile.duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(profile.gain * (modifiers.gainScale ?? 1), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + profile.duration);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + profile.duration + 0.03);
  }

  function pulseHaptic(eventName) {
    var pattern = getHapticPattern(eventName);
    var vibrate = root.navigator?.vibrate || root.navigator?.webkitVibrate;
    if (!pattern.length || !vibrate) return;

    try {
      vibrate.call(root.navigator, pattern);
    } catch {
      // Haptics are best-effort and should never interrupt play.
    }
  }

  function play(name, modifiers = {}) {
    if (disposed || !enabled || paused) return;
    var ctx = getContext();
    if (!ctx) return;
    resumeContext(ctx);
    if (modifiers.haptic !== false) pulseHaptic(name);

    if (playSample(name, ctx, modifiers)) return;
    loadSample(name);
    playFallback(name, ctx, modifiers);
  }

  function playEvent(eventName) {
    if (disposed || !enabled || paused) return;
    var plan = getAudioEventPlan(eventName);
    if (!plan.length) return;
    var schedule = root.setTimeout || (typeof setTimeout !== "undefined" ? setTimeout : null);

    if (enabled) pulseHaptic(eventName);
    if (/goal/.test(eventName) && !/miss/.test(eventName)) swellCrowd(AMBIENCE_PROFILE.swell.goal);
    else if (/save/.test(eventName)) swellCrowd(AMBIENCE_PROFILE.swell.save);
    else if (/miss|frame/.test(eventName)) swellCrowd(AMBIENCE_PROFILE.swell.miss);
    plan.forEach((cue) => {
      var delayMs = Math.max(0, Math.round((cue.delay || 0) * 1000));
      if (delayMs > 0 && schedule) {
        var cueTimer = {};
        pendingCues.add(cueTimer);
        cueTimer.id = schedule.call(root, () => {
          if (!pendingCues.delete(cueTimer)) return;
          play(cue.name, { ...cue, haptic: false });
        }, delayMs);
      } else {
        play(cue.name, { ...cue, haptic: false });
      }
    });
  }

  function cancelCues() {
    for (const cueTimer of pendingCues) (root.clearTimeout || clearTimeout).call(root,cueTimer.id);
    pendingCues.clear();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    loads.abort();
    cancelCues();
    stopAmbience();
    const ctx=context;
    context=null; sampleBuffers={}; samplePromises={};
    if (ctx && ctx.state!=="closed") void ctx.close?.()?.catch?.(()=>{});
  }

  function toggle() {
    if (disposed) return false;
    enabled = !enabled;
    if (enabled) {
      prime();
      if (ambienceWanted) startAmbience();
    } else cancelCues();
    syncCrowdGain();
    return enabled;
  }

  function getStatus() {
    if (!AudioContextCtor || contextUnavailable || disposed) return "unavailable";
    if (!enabled) return "muted";
    if (unlocked || context?.state === "running") return "ready";
    return "locked";
  }

  return {
    dispose,
    prime,
    preload,
    play,
    playEvent,
    pulseHaptic,
    startAmbience,
    setPaused,
    stopAmbience,
    getAmbienceStatus,
    toggle,
    getStatus,
    isEnabled() {
      return enabled;
    },
  };
}
