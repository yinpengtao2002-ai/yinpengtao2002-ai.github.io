import { describe, expect, it } from "vitest";
import { createShotControls } from "../src/ui/shot-controls.js";

function fakeElement() {
  const children = new Map();
  const listeners = {};
  return {
    dataset: {},
    style: { setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    fire: (type, e) => listeners[type]?.({ pointerId: 1, clientX: 0, clientY: 0, preventDefault() {}, stopPropagation() {}, ...e }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    setAttribute() {},
    appendChild(child) { this.child = child; },
    remove() {},
    querySelector(selector) {
      if (!children.has(selector)) children.set(selector, fakeElement());
      return children.get(selector);
    },
  };
}

function setup() {
  const stage = fakeElement();
  const listeners = {};
  const windowRef = { addEventListener: (type, fn) => { listeners[type] = fn; }, removeEventListener() {} };
  const controls = createShotControls(stage, { createElement: fakeElement }, windowRef);
  const key = (type, code) => listeners[type]({ code, preventDefault() {} });
  const button = stage.child.querySelector(".shot-power-button");
  const stick = stage.child.querySelector(".shot-stick");
  stage.child.querySelector(".shot-stick-ring").getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
  controls.onPress(() => controls.setCharging(true));
  controls.resetAim();
  controls.setPhase("aim");
  return { controls, key, stage, button, stick };
}

describe("bending a shot", () => {
  it("turns left and right from aiming into curl once the power is charging", () => {
    const { controls, key } = setup();
    key("keydown", "ArrowRight");
    controls.tick(0.2);
    const aimed = controls.getAim();
    expect(aimed.yaw).toBeLessThan(-0.2);
    expect(aimed.curl).toBeCloseTo(0);
    // Still holding the key when he starts to charge: it keeps on aiming.
    key("keydown", "Space");
    key("keydown", "ArrowRight");
    controls.tick(0.1);
    expect(controls.getAim().yaw).toBeLessThan(aimed.yaw);
    expect(controls.getAim().curl).toBeCloseTo(0);
    key("keyup", "ArrowRight");
    const { yaw } = controls.getAim();
    key("keydown", "ArrowLeft");
    controls.tick(0.2);
    key("keyup", "ArrowLeft");
    expect(controls.getAim().yaw).toBe(yaw);
    expect(controls.getAim().curl).toBeGreaterThan(0.3); // screen-left is world +X
    // Height can still be changed, and the bend stays for the run-up.
    key("keydown", "ArrowUp");
    controls.setPhase("runup");
    controls.tick(0.1);
    expect(controls.getAim().loft).toBeGreaterThan(aimed.loft);
    expect(controls.getAim().curl).toBeGreaterThan(0.3);
    controls.resetAim();
    expect(controls.getAim().curl).toBeCloseTo(0);
  });

  it("bends by sliding the thumb on the strike button, on a turned phone as well", () => {
    for (const forced of [false, true]) {
      const { controls, stage, button, stick } = setup();
      if (forced) stage.dataset.mobileLandscape = "forced";
      const right = (d) => (forced ? { clientX: 0, clientY: d } : { clientX: d, clientY: 0 });
      button.fire("pointerdown");
      button.fire("pointermove", right(4));
      expect(controls.getAim().curl).toBeCloseTo(0); // a resting thumb is not a slide
      button.fire("pointermove", right(60));
      expect(controls.getAim().curl).toBeLessThan(-0.5);
      button.fire("pointermove", right(400));
      expect(controls.getAim().curl).toBe(-1);
      stick.fire("pointerdown", { pointerId: 2, clientX: forced ? 50 : 84, clientY: forced ? 84 : 50 });
      expect(controls.getAim().yaw).toBeLessThan(-0.9);
      expect(controls.getAim().loft).toBeCloseTo(0.5);
    }
  });
});
