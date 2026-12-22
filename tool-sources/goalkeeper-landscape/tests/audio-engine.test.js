import { describe, expect, it } from "vitest";
import * as AudioModule from "../src/audio/audio-engine.js";
import { createAudioEngine, fillCrowdLoop, getAmbienceProfile, getSoundAssetManifest } from "../src/audio/audio-engine.js";

function createFakeAudioRoot() {
  var decodedBuffers = [];
  var startedSources = [];
  var fetchedUrls = [];
  var crowdGains = [];
  var destination = {};
  var context = {
    currentTime: 1,
    state: "running",
    destination,
    resumeCalls: 0,
    resume() {
      this.resumeCalls += 1;
      this.state = "running";
      return Promise.resolve();
    },
    decodeAudioData(arrayBuffer) {
      var decoded = { kind: "decoded", bytes: arrayBuffer.byteLength, index: decodedBuffers.length };
      decodedBuffers.push(decoded);
      return Promise.resolve(decoded);
    },
    createBufferSource() {
      var source = {
        buffer: null,
        playbackRate: {
          value: 1,
          setValueAtTime(value) {
            this.value = value;
          },
        },
        connect(target) {
          this.target = target;
        },
        start(time) {
          this.startedAt = time;
          startedSources.push(this);
        },
        stop(time) {
          this.stoppedAt = time;
        },
      };
      return source;
    },
    sampleRate: 100,
    createBuffer(channels, length) {
      var data = Array.from({ length: channels }, () => new Float32Array(length));
      return { kind: "crowd", getChannelData: (channel) => data[channel] };
    },
    createBiquadFilter() {
      return {
        frequency: { value: 0, setTargetAtTime() {} },
        Q: { value: 0 },
        connect(target) {
          this.target = target;
        },
      };
    },
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime(value) {
            this.value = value;
          },
          setTargetAtTime(value) {
            crowdGains.push(value);
          },
        },
        connect(target) {
          this.target = target;
        },
      };
    },
    createOscillator() {
      throw new Error("oscillator fallback should not be used when a sample is decoded");
    },
  };

  return {
    crowdGains,
    fetchedUrls,
    decodedBuffers,
    startedSources,
    AudioContext: function AudioContext() {
      return context;
    },
    fetch(url) {
      fetchedUrls.push(url);
      return Promise.resolve({
        ok: true,
        arrayBuffer() {
          return Promise.resolve(new ArrayBuffer(8));
        },
      });
    },
  };
}

function createUnlockAudioRoot() {
  var startedOscillators = [];
  var gainValues = [];
  var context = {
    currentTime: 2,
    state: "suspended",
    destination: {},
    resumeCalls: 0,
    resume() {
      this.resumeCalls += 1;
      this.state = "running";
      return Promise.resolve();
    },
    decodeAudioData(arrayBuffer) {
      return Promise.resolve({ kind: "decoded", bytes: arrayBuffer.byteLength });
    },
    createOscillator() {
      return {
        type: "sine",
        frequency: {
          setValueAtTime() {},
        },
        connect(target) {
          this.target = target;
        },
        start(time) {
          startedOscillators.push(time);
        },
        stop(time) {
          this.stoppedAt = time;
        },
      };
    },
    createGain() {
      return {
        gain: {
          setValueAtTime(value) {
            gainValues.push(value);
          },
        },
        connect(target) {
          this.target = target;
        },
      };
    },
  };

  return {
    context,
    startedOscillators,
    gainValues,
    AudioContext: function AudioContext() {
      return context;
    },
    fetch() {
      return Promise.resolve({
        ok: true,
        arrayBuffer() {
          return Promise.resolve(new ArrayBuffer(8));
        },
      });
    },
  };
}

function createLayeredAudioRoot() {
  var startedSources = [];
  var startedOscillators = [];
  var scheduledDelays = [];
  var vibrationPatterns = [];
  var context = {
    currentTime: 3,
    state: "running",
    destination: {},
    decodeAudioData(arrayBuffer) {
      return Promise.resolve({ kind: "decoded", bytes: arrayBuffer.byteLength });
    },
    createBufferSource() {
      var source = {
        buffer: null,
        playbackRate: {
          value: 1,
          setValueAtTime(value) {
            this.value = value;
          },
        },
        connect(target) {
          this.target = target;
        },
        start(time) {
          this.startedAt = time;
          startedSources.push(this);
        },
      };
      return source;
    },
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime(value) {
            this.value = value;
          },
          exponentialRampToValueAtTime(value) {
            this.value = value;
          },
        },
        connect(target) {
          this.target = target;
        },
      };
    },
    createOscillator() {
      return {
        type: "sine",
        frequency: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect(target) {
          this.target = target;
        },
        start(time) {
          this.startedAt = time;
          startedOscillators.push(this);
        },
        stop(time) {
          this.stoppedAt = time;
        },
      };
    },
  };

  return {
    context,
    startedSources,
    startedOscillators,
    scheduledDelays,
    AudioContext: function AudioContext() {
      return context;
    },
    fetch() {
      return Promise.resolve({
        ok: true,
        arrayBuffer() {
          return Promise.resolve(new ArrayBuffer(8));
        },
      });
    },
    setTimeout(callback, delay) {
      scheduledDelays.push(delay);
      callback();
      return scheduledDelays.length;
    },
    navigator: {
      vibrate(pattern) {
        vibrationPatterns.push(pattern);
        return true;
      },
    },
    vibrationPatterns,
  };
}

describe("audio engine", () => {
  it.each(["suspended","interrupted"])("a resume gesture restarts a %s context without playing the unlock note twice", async (state) => {
    const root = createUnlockAudioRoot(), audio = createAudioEngine(root);
    await audio.prime(); root.context.state = state;
    await audio.prime();
    expect(root.context.state).toBe("running");
    expect(root.context.resumeCalls).toBe(2);
    expect(root.startedOscillators.length).toBe(1);
    audio.dispose();
  });

  it("retries failed recordings on a fresh gesture and keeps just one crowd loop", async () => {
    const root = createFakeAudioRoot(), fetch = root.fetch;
    root.fetch = () => Promise.reject(Error("offline"));
    const audio = createAudioEngine(root);
    await audio.prime();
    expect(audio.startAmbience()).toBe(true);
    root.fetch = fetch;
    await audio.prime();
    audio.startAmbience();
    await audio.prime();
    expect(root.fetchedUrls).toHaveLength(3);
    expect(root.startedSources.filter(s=>s.loop)).toHaveLength(1);
    audio.dispose();
  });
  it("decodes a shared recording once even when three cues use different pitches", async () => {
    const root=createFakeAudioRoot(), audio=createAudioEngine(root);
    await Promise.all([audio.prime(),audio.preload(),audio.startAmbience()]);
    expect(root.fetchedUrls.length).toBe(new Set(root.fetchedUrls).size);
    for(const cue of ["save","catch","frame"]) audio.play(cue);
    const impacts=root.startedSources.filter(s=>!s.loop);
    expect(new Set(impacts.map(s=>s.buffer)).size).toBe(1);
    expect(new Set(impacts.map(s=>s.playbackRate.value)).size).toBe(3);
  });

  it("can start muted without creating a context and unlocks when sound is enabled", async () => {
    const root=createFakeAudioRoot(), Original=root.AudioContext;
    let contexts=0;
    root.AudioContext=function(){contexts++;return new Original();};
    const audio=createAudioEngine(root);
    audio.toggle();await audio.prime();audio.startAmbience();
    expect(contexts).toBe(0);expect(root.fetchedUrls).toEqual([]);
    audio.toggle();audio.startAmbience();
    expect(contexts).toBe(1);expect(audio.getAmbienceStatus()).toBe("playing");
  });

  it("stays playable without Web Audio when the browser refuses a context", async () => {
    const audio=createAudioEngine({AudioContext:function(){throw new Error("device unavailable")}});
    await audio.prime();expect(audio.startAmbience()).toBe(false);
    expect(()=>audio.play("shot")).not.toThrow();expect(audio.getStatus()).toBe("unavailable");
  });

  it("closes once on unmount and cannot play an old delayed cue or a late recording", async () => {
    const root=createLayeredAudioRoot();let closed=0, scheduled, release, cleared=0;
    root.context.close=()=>{closed++;return Promise.resolve();};
    root.setTimeout=fn=>{scheduled=fn;return 9;};root.clearTimeout=()=>cleared++;
    root.fetch=()=>new Promise(r=>{release=()=>r({ok:true,arrayBuffer:async()=>new ArrayBuffer(8)});});
    const audio=createAudioEngine(root);
    audio.playEvent("save-streak");audio.play("shot");
    const before=root.startedOscillators.length;
    audio.dispose();audio.dispose();release();scheduled();
    expect(audio.startAmbience()).toBe(false);
    await Promise.resolve();
    expect(closed).toBe(1);expect(cleared).toBe(1);
    expect(root.startedSources).toEqual([]);expect(root.startedOscillators).toHaveLength(before);
  });
  it("maps core game events to downloaded football-style samples", () => {
    const manifest = getSoundAssetManifest();

    expect(manifest.shot.url).toBe("/tools/goalkeeper-landscape/audio/mixkit-soccer-ball-kick-2099.wav");
    expect(manifest.save.url).toBe("/tools/goalkeeper-landscape/audio/mixkit-hitting-soccer-ball-2112.wav");
    expect(manifest.catch.url).toBe("/tools/goalkeeper-landscape/audio/mixkit-hitting-soccer-ball-2112.wav");
    expect(manifest.frame.url).toBe("/tools/goalkeeper-landscape/audio/mixkit-hitting-soccer-ball-2112.wav");
    expect(manifest.frame.playbackRate).toBeGreaterThan(manifest.save.playbackRate);
    expect(manifest.goal.url).toBe("/tools/goalkeeper-landscape/audio/mixkit-basketball-ball-hitting-net-2084.wav");
  });

  it("has no music track and keeps the crowd far below the ball", async () => {
    const root = createFakeAudioRoot();
    const audio = createAudioEngine(root);
    await audio.preload();
    audio.startAmbience();
    expect(root.fetchedUrls.filter((url) => !url.endsWith(".wav"))).toEqual([]);

    const ambience = getAmbienceProfile();
    const quietestHit = Math.min(...Object.values(getSoundAssetManifest()).map((sound) => sound.gain));
    expect(ambience.gain).toBeGreaterThan(0);
    expect(ambience.gain).toBeLessThan(quietestHit / 10);
    for (const swell of Object.values(ambience.swell)) expect(swell.gain).toBeLessThan(quietestHit / 3);
  });

  it("starts, pauses, resumes, and stops the crowd murmur", () => {
    const root = createFakeAudioRoot();
    const audio = createAudioEngine(root);
    const { gain } = getAmbienceProfile();

    audio.startAmbience();
    const crowd = root.startedSources[0];
    expect(crowd.loop).toBe(true);
    expect(audio.getAmbienceStatus()).toBe("playing");
    expect(root.crowdGains.at(-1)).toBe(gain);

    audio.setPaused(true);
    expect(audio.getAmbienceStatus()).toBe("paused");
    expect(root.crowdGains.at(-1)).toBe(0);
    audio.setPaused(false);
    expect(audio.getAmbienceStatus()).toBe("playing");
    expect(root.crowdGains.at(-1)).toBe(gain);

    audio.stopAmbience();
    expect(crowd.stoppedAt).toBeGreaterThan(1);
    expect(root.crowdGains.at(-1)).toBe(0);
    expect(audio.getAmbienceStatus()).toBe("stopped");
  });

  it("loops the crowd without a jump at the seam", () => {
    const rate = 8000, data = new Float32Array(rate * 8);
    let seed = 7;
    fillCrowdLoop(data, rate, 1, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
    let widest = 0;
    for (let i = 1; i < data.length; i += 1) widest = Math.max(widest, Math.abs(data[i] - data[i - 1]));
    expect(widest).toBeGreaterThan(0);
    expect(Math.abs(data[0] - data.at(-1))).toBeLessThanOrEqual(widest);
  });

  it("preloads and plays decoded samples instead of synthetic oscillators", async () => {
    const root = createFakeAudioRoot();
    const audio = createAudioEngine(root);

    await audio.preload();
    audio.play("goal");

    expect(root.fetchedUrls).toContain("/tools/goalkeeper-landscape/audio/mixkit-basketball-ball-hitting-net-2084.wav");
    expect(root.startedSources).toHaveLength(1);
    expect(root.startedSources[0].buffer).toEqual(expect.objectContaining({ kind: "decoded" }));
  });

  it("unlocks browser audio immediately when primed from the start gesture", () => {
    const root = createUnlockAudioRoot();
    const audio = createAudioEngine(root);

    audio.prime();

    expect(root.context.resumeCalls).toBe(1);
    expect(root.startedOscillators).toHaveLength(1);
    expect(root.gainValues).toContain(0.0001);
  });

  it("reports whether audio is locked, ready, muted, or unavailable for the HUD", () => {
    const root = createUnlockAudioRoot();
    const audio = createAudioEngine(root);

    expect(audio.getStatus).toBeTypeOf("function");
    expect(audio.getStatus()).toBe("locked");

    audio.prime();

    expect(audio.getStatus()).toBe("ready");

    audio.toggle();

    expect(audio.getStatus()).toBe("muted");

    audio.toggle();

    expect(audio.getStatus()).toBe("ready");

    const unavailableAudio = createAudioEngine({});

    expect(unavailableAudio.getStatus()).toBe("unavailable");
  });

  it("exposes restrained layered audio plans for high-value match events", () => {
    expect(AudioModule.getAudioEventPlan).toBeTypeOf("function");

    expect(AudioModule.getAudioEventPlan("clean-save")).toEqual([
      expect.objectContaining({ name: "tick", marker: "clean-save-audio-cue", gainScale: expect.any(Number) }),
    ]);
    expect(AudioModule.getAudioEventPlan("frame-rattle")).toEqual([
      expect.objectContaining({ name: "tick", marker: "frame-rattle-audio-cue", gainScale: expect.any(Number) }),
    ]);
    expect(AudioModule.getAudioEventPlan("goal-net")).toEqual([
      expect.objectContaining({ name: "tick", marker: "goal-net-audio-cue", gainScale: expect.any(Number) }),
    ]);
    expect(AudioModule.getAudioEventPlan("court-skid")).toEqual([
      expect.objectContaining({ name: "court", marker: "court-skid-audio-cue" }),
      expect.objectContaining({ name: "tick", delay: expect.any(Number), gainScale: expect.any(Number) }),
    ]);
    expect(AudioModule.getAudioEventPlan("save-streak")).toEqual([
      expect.objectContaining({ name: "tick", marker: "save-streak-audio-cue", gainScale: expect.any(Number) }),
    ]);
    expect(AudioModule.getAudioEventPlan("danger-goal")).toEqual([
      expect.objectContaining({ name: "tick", marker: "danger-goal-audio-cue", gainScale: expect.any(Number) }),
    ]);
    expect(AudioModule.getAudioEventPlan("round-end")).toEqual([
      expect.objectContaining({ name: "frame", marker: "round-end-audio-cue" }),
      expect.objectContaining({ name: "tick", delay: expect.any(Number), gainScale: expect.any(Number) }),
    ]);
    expect(AudioModule.getAudioEventPlan("penalty-team-goal")).toEqual([
      expect.objectContaining({ name: "tick", marker: "penalty-team-goal-audio-cue" }),
      expect.objectContaining({ name: "save", delay: expect.any(Number) }),
    ]);
    expect(AudioModule.getAudioEventPlan("penalty-team-miss")).toEqual([
      expect.objectContaining({ name: "frame", marker: "penalty-team-miss-audio-cue" }),
    ]);
    expect(AudioModule.getAudioEventPlan("unknown")).toEqual([]);
  });

  it("exposes restrained mobile haptic patterns for core keeper events", () => {
    expect(AudioModule.getHapticPattern).toBeTypeOf("function");

    expect(AudioModule.getHapticPattern("save")).toEqual([16]);
    expect(AudioModule.getHapticPattern("clean-save")).toEqual([16]);
    expect(AudioModule.getHapticPattern("frame")).toEqual([24, 32, 16]);
    expect(AudioModule.getHapticPattern("frame-rattle")).toEqual([24, 32, 16]);
    expect(AudioModule.getHapticPattern("goal")).toEqual([42, 35, 58]);
    expect(AudioModule.getHapticPattern("court-skid")).toEqual([9]);
    expect(AudioModule.getHapticPattern("save-streak")).toEqual([16, 30, 16]);
    expect(AudioModule.getHapticPattern("unknown")).toEqual([]);
  });

  it("plays layered match events with scheduled secondary cues", async () => {
    const root = createLayeredAudioRoot();
    const audio = createAudioEngine(root);

    await audio.preload();
    expect(audio.playEvent).toBeTypeOf("function");
    audio.playEvent("save-streak");

    expect(root.startedSources).toHaveLength(0);
    expect(root.startedOscillators).toHaveLength(1);
    expect(root.scheduledDelays).toEqual([40]);
    expect(root.vibrationPatterns).toEqual([[16, 30, 16]]);
  });

  it("does not replay the same physical impact sample for outcome confirmation events", () => {
    expect(AudioModule.getAudioEventPlan("clean-save").map((cue) => cue.name)).not.toContain("save");
    expect(AudioModule.getAudioEventPlan("save-streak").map((cue) => cue.name)).not.toContain("save");
    expect(AudioModule.getAudioEventPlan("goal-net").map((cue) => cue.name)).not.toContain("goal");
    expect(AudioModule.getAudioEventPlan("danger-goal").map((cue) => cue.name)).not.toContain("goal");
    expect(AudioModule.getAudioEventPlan("frame-rattle").map((cue) => cue.name)).not.toContain("frame");
  });
});
