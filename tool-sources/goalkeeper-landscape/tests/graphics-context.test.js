import { describe, expect, it } from "vitest";
import { openGraphicsContext } from "../src/three/graphics-context.js";
import { setKeeperBootState } from "../src/ui/boot-state.js";

const modern = { WebGL2RenderingContext: class {} };

function createCanvas(answer, reason = "") {
  const listeners = new Set();
  const attempts = [];
  return {
    attempts,
    listeners,
    addEventListener: (type, listener) => listeners.add(listener),
    removeEventListener: (type, listener) => listeners.delete(listener),
    getContext(type, attributes) {
      attempts.push(attributes);
      const context = answer(attributes);
      if (!context) listeners.forEach((listener) => listener({ statusMessage: reason }));
      return context;
    },
  };
}

function bootStateOf(canvas, windowRef) {
  try {
    openGraphicsContext(canvas, windowRef);
  } catch (error) {
    return error.bootState;
  }
  return "opened";
}

describe("opening the 3D canvas", () => {
  it("asks once, for full quality, on a working machine", () => {
    const context = {};
    const canvas = createCanvas(() => context);
    expect(openGraphicsContext(canvas, modern)).toBe(context);
    expect(canvas.attempts).toHaveLength(1);
    expect(canvas.attempts[0]).toMatchObject({ antialias: true, powerPreference: "high-performance" });
  });

  it("falls back to a plain context when the full one is refused", () => {
    const context = {};
    const canvas = createCanvas((attributes) => (attributes.antialias ? null : context));
    expect(openGraphicsContext(canvas, modern)).toBe(context);
    expect(canvas.attempts[1]).toMatchObject({ antialias: false, powerPreference: "default" });
    expect(canvas.listeners.size).toBe(0);
  });

  it("tells the causes apart, each with its own message", () => {
    const states = [
      bootStateOf(createCanvas(() => null, "GL_VENDOR = Disabled"), modern),
      bootStateOf(createCanvas(() => null, "disabled by enterprise policy or commandline switch"), modern),
      bootStateOf(createCanvas(() => null), {}),
    ];
    expect(states).toEqual(["graphics", "graphics-policy", "graphics-outdated"]);

    const messages = states.map((state) => {
      const notice = { textContent: "" };
      setKeeperBootState({ dataset: {}, querySelector: () => notice }, state);
      return notice.textContent;
    });
    expect(messages.every(Boolean)).toBe(true);
    expect(new Set(messages).size).toBe(3);
  });
});
