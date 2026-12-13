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

const MUSIC_ASSET = {
  url: "/tools/goalkeeper-landscape/audio/mixkit-sports-rock-78.mp3",
  title: "Sports Rock",
  author: "Ahjay Stelino",
  sourceUrl: "https://mixkit.co/free-stock-music/sports/",
  license: "Mixkit Stock Music Free License",
  licenseUrl: "https://mixkit.co/license/#musicFree",
  gain: 0.13,
  pausedGain: 0.0001,
  loopStart: 6,
  loopEnd: 96,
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

export function getMusicAssetManifest() {
  return { ...MUSIC_ASSET };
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
  var musicBuffer = null;
  var musicPromise = null;
  var musicFailed = false;
  var musicSource = null;
  var musicGain = null;
  var musicWanted = false;
  var musicPaused = false;
  var disposed = false;
  var contextUnavailable = false;
  var pendingCues = new Set();
  var loads = new AbortController();
  var crowd = null;
  var CROWD_BASE_GAIN = 0.045;

  // A synthesized stadium crowd bed: filtered noise that murmurs under play
  // and swells on goals and saves. Optional: skipped if the API is missing.
  function startCrowd(ctx) {
    if (crowd || !ctx?.createBuffer || !ctx.createBufferSource || !ctx.createBiquadFilter || !ctx.createGain) return;
    try {
      var seconds = 3;
      var rate = ctx.sampleRate || 44100;
      var buffer = ctx.createBuffer(2, Math.floor(seconds * rate), rate);
      for (var channel = 0; channel < 2; channel += 1) {
        var data = buffer.getChannelData(channel);
        var last = 0;
        for (var i = 0; i < data.length; i += 1) {
          // Brownish noise with slow swells reads as a distant crowd.
          last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          var swell = 0.7 + 0.3 * Math.sin((i / rate) * Math.PI * 2 * (0.33 + channel * 0.07));
          data[i] = last * 3.2 * swell;
        }
      }
      var source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      var band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 720;
      band.Q.value = 0.55;
      var gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(band);
      band.connect(gain);
      gain.connect(ctx.destination);
      source.start(ctx.currentTime || 0);
      crowd = { source, band, gain };
      syncCrowdGain();
    } catch {
      crowd = null;
    }
  }

  function syncCrowdGain(target) {
    if (!crowd || !context) return;
    var now = context.currentTime || 0;
    var value = !enabled || musicPaused || !musicWanted ? 0 : target ?? CROWD_BASE_GAIN;
    try {
      crowd.gain.gain.cancelScheduledValues?.(now);
      crowd.gain.gain.setTargetAtTime?.(value, now, 0.25);
    } catch { /* Audio is optional. */ }
  }

  function swellCrowd(peak, hold = 1.6, pitch = 720) {
    if (!crowd || !context || !enabled || musicPaused) return;
    var now = context.currentTime || 0;
    try {
      var g = crowd.gain.gain;
      g.cancelScheduledValues?.(now);
      g.setTargetAtTime?.(peak, now, 0.08);
      g.setTargetAtTime?.(CROWD_BASE_GAIN, now + hold, 0.9);
      crowd.band.frequency.setTargetAtTime?.(pitch, now, 0.1);
      crowd.band.frequency.setTargetAtTime?.(720, now + hold, 0.9);
    } catch { /* Audio is optional. */ }
  }

  function stopCrowd() {
    var current = crowd;
    crowd = null;
    if (!current) return;
    try { current.source.stop(context?.currentTime || 0); } catch { /* already stopped */ }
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
    if (musicFailed) { musicFailed = false; musicPromise = null; }
    return preload().then(() => {
      if (musicWanted && !musicPaused && musicBuffer && !musicSource) return startMusic();
    });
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

  function loadMusic() {
    var ctx = getContext();
    var fetcher = getFetcher();
    if (!ctx || !fetcher || !ctx.decodeAudioData) return Promise.resolve(null);
    if (musicBuffer) return Promise.resolve(musicBuffer);
    if (musicPromise) return musicPromise;

    musicPromise = fetcher(MUSIC_ASSET.url, {signal:loads.signal})
      .then((response) => {
        if (!response || !response.ok) return null;
        return response.arrayBuffer();
      })
      .then((arrayBuffer) => {
        if (!arrayBuffer || disposed) return null;
        return ctx.decodeAudioData(arrayBuffer);
      })
      .then((buffer) => {
        if (!disposed) musicBuffer = buffer;
        return buffer;
      })
      .catch(() => null)
      .then(buffer => { if (!disposed) musicFailed = !buffer; return buffer; });
    return musicPromise;
  }

  function preload() {
    if (!getContext()) return Promise.resolve();
    return Promise.all([...Object.keys(SAMPLE_ASSETS).map(loadSample), loadMusic()]).then(() => undefined);
  }

  function getMusicGainValue() {
    if (!enabled || musicPaused) return MUSIC_ASSET.pausedGain;
    return MUSIC_ASSET.gain;
  }

  function syncMusicGain() {
    var ctx = context;
    if (!musicGain || !ctx) return;
    setAudioParam(musicGain.gain, getMusicGainValue(), ctx.currentTime || 0);
  }

  function startMusic() {
    if (disposed) return Promise.resolve(false);
    musicWanted = true;
    var ctx = getContext();
    if (!ctx || !ctx.createBufferSource || !ctx.createGain) return Promise.resolve(false);
    resumeContext(ctx);
    if (musicSource) {
      syncMusicGain();
      return Promise.resolve(true);
    }

    return loadMusic().then((buffer) => {
      if (!buffer || disposed || !enabled || !musicWanted || musicSource) return Boolean(musicSource);
      var source = ctx.createBufferSource();
      var gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = MUSIC_ASSET.loopStart;
      source.loopEnd = MUSIC_ASSET.loopEnd;
      source.connect(gain);
      gain.connect(ctx.destination);
      musicSource = source;
      musicGain = gain;
      syncMusicGain();
      source.start(ctx.currentTime || 0, MUSIC_ASSET.loopStart);
      startCrowd(ctx);
      source.onended = () => {
        if (musicSource !== source) return;
        musicSource = null;
        musicGain = null;
      };
      unlocked = true;
      return true;
    });
  }

  function setMusicPaused(paused) {
    musicPaused = Boolean(paused);
    if (musicPaused) cancelCues();
    syncMusicGain();
    syncCrowdGain();
  }

  function stopMusic() {
    musicWanted = false;
    stopCrowd();
    var source = musicSource;
    musicSource = null;
    musicGain = null;
    if (!source?.stop) return;
    try {
      source.stop(context?.currentTime || 0);
    } catch {
      // A source can only be stopped once; cleanup should stay idempotent.
    }
  }

  function getMusicStatus() {
    if (!AudioContextCtor || contextUnavailable || disposed) return "unavailable";
    if (musicWanted && (!enabled || musicPaused)) return "paused";
    if (musicWanted && musicFailed) return "unavailable";
    if (!musicSource) return musicWanted ? "loading" : "stopped";
    if (!enabled || musicPaused) return "paused";
    return "playing";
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
    if (disposed || !enabled || musicPaused) return;
    var ctx = getContext();
    if (!ctx) return;
    resumeContext(ctx);
    if (modifiers.haptic !== false) pulseHaptic(name);

    if (playSample(name, ctx, modifiers)) return;
    loadSample(name);
    playFallback(name, ctx, modifiers);
  }

  function playEvent(eventName) {
    if (disposed || !enabled || musicPaused) return;
    var plan = getAudioEventPlan(eventName);
    if (!plan.length) return;
    var schedule = root.setTimeout || (typeof setTimeout !== "undefined" ? setTimeout : null);

    if (enabled) pulseHaptic(eventName);
    if (/goal/.test(eventName) && !/miss/.test(eventName)) swellCrowd(0.3, 2.2, 900);
    else if (/save/.test(eventName)) swellCrowd(0.22, 1.5, 820);
    else if (/miss|frame/.test(eventName)) swellCrowd(0.16, 1.0, 430);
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
    stopMusic();
    const ctx=context;
    context=null; musicBuffer=null; musicPromise=null; sampleBuffers={}; samplePromises={};
    if (ctx && ctx.state!=="closed") void ctx.close?.()?.catch?.(()=>{});
  }

  function toggle() {
    if (disposed) return false;
    enabled = !enabled;
    if (enabled) {
      prime();
      if (musicWanted) startMusic();
    } else cancelCues();
    syncMusicGain();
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
    startMusic,
    setMusicPaused,
    stopMusic,
    getMusicStatus,
    toggle,
    getStatus,
    isEnabled() {
      return enabled;
    },
  };
}
