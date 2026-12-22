import { describe, expect, it, vi } from "vitest";
import { createReplayOverlay } from "../src/ui/replay-overlay.js";
import { createShotControls } from "../src/ui/shot-controls.js";

function fakeElement() {
  const children = new Map();
  return {
    dataset: {},
    style: { setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    setAttribute() {},
    appendChild() {},
    remove() {},
    querySelector(selector) {
      if (!children.has(selector)) children.set(selector, fakeElement());
      return children.get(selector);
    },
  };
}

// A window that runs capture listeners first and honours stopImmediatePropagation.
function fakeWindow() {
  const listeners = [];
  return {
    listeners,
    addEventListener: (type, fn, capture = false) => listeners.push({ type, fn, capture }),
    removeEventListener(type, fn, capture = false) {
      const i = listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture);
      if (i >= 0) listeners.splice(i, 1);
    },
    key(type, options = {}) {
      let stopped = false;
      const event = {
        code: "Space",
        repeat: false,
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { stopped = true; },
        ...options,
      };
      for (const l of [...listeners].filter((x) => x.type === type).sort((a, b) => b.capture - a.capture)) {
        if (!stopped) l.fn(event);
      }
      return event;
    },
  };
}

function setup(options) {
  const documentRef = { createElement: fakeElement };
  const stage = fakeElement();
  const windowRef = fakeWindow();
  const controls = createShotControls(stage, documentRef, windowRef);
  const overlay = createReplayOverlay(stage, documentRef, windowRef, options);
  const press = vi.fn();
  const release = vi.fn();
  controls.onPress(press);
  controls.onRelease(release);
  // Skipping hands the controls straight back, as the game does.
  const skip = vi.fn(() => {
    overlay.hide();
    controls.setPhase("aim");
  });
  overlay.onSkip(skip);
  return { windowRef, overlay, controls, press, release, skip };
}

describe("skipping a replay with the space bar", () => {
  it("skips once and never leaks the same press into the next kick", () => {
    const t = setup();
    t.controls.setPhase("hidden");
    t.overlay.show({});
    expect(t.windowRef.key("keydown").defaultPrevented).toBe(true);
    t.windowRef.key("keydown", { repeat: true });
    expect(t.windowRef.key("keyup").defaultPrevented).toBe(true);
    expect(t.skip).toHaveBeenCalledTimes(1);
    expect(t.press).not.toHaveBeenCalled();
    expect(t.release).not.toHaveBeenCalled();

    t.windowRef.key("keydown");
    t.windowRef.key("keyup");
    expect(t.skip).toHaveBeenCalledTimes(1);
    expect(t.press).toHaveBeenCalledTimes(1);
    expect(t.release).toHaveBeenCalledTimes(1);
  });

  it("ignores a key still held down from the strike until it is pressed afresh", () => {
    const t = setup();
    t.overlay.show({});
    t.windowRef.key("keydown", { repeat: true });
    t.windowRef.key("keyup");
    expect(t.skip).not.toHaveBeenCalled();
    t.windowRef.key("keydown");
    expect(t.skip).toHaveBeenCalledTimes(1);
  });

  it("leaves other keys, shortcuts and a paused game alone", () => {
    let paused = false;
    const t = setup({ keysEnabled: () => !paused });
    t.overlay.show({});
    expect(t.windowRef.key("keydown", { code: "Enter" }).defaultPrevented).toBe(false);
    t.windowRef.key("keydown", { metaKey: true });
    paused = true;
    expect(t.windowRef.key("keydown").defaultPrevented).toBe(false);
    expect(t.skip).not.toHaveBeenCalled();
  });

  it("watches a kick again with R, only while the button is on offer", () => {
    let paused = false;
    const t = setup({ keysEnabled: () => !paused });
    const again = vi.fn();
    t.overlay.onAgain(again);
    t.windowRef.key("keydown", { code: "KeyR" });
    expect(again).not.toHaveBeenCalled();

    t.overlay.setAgainVisible(true);
    t.windowRef.key("keydown", { code: "KeyR", repeat: true });
    expect(t.windowRef.key("keydown", { code: "KeyR", metaKey: true }).defaultPrevented).toBe(false);
    paused = true;
    t.windowRef.key("keydown", { code: "KeyR" });
    expect(again).not.toHaveBeenCalled();

    paused = false;
    t.windowRef.key("keydown", { code: "KeyR" });
    expect(again).toHaveBeenCalledTimes(1);
    expect(t.skip).not.toHaveBeenCalled();
  });

  it("stops listening once disposed", () => {
    const t = setup();
    t.overlay.dispose();
    t.controls.dispose();
    expect(t.windowRef.listeners).toEqual([]);
  });
});
