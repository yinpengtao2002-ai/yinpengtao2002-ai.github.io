// FIFA / eFootball style penalty controls: a direction stick (or arrow keys),
// a hold-to-charge power meter and a timing ring for the strike. There is no
// way to pick a point on the goal: the stick sets direction and loft only.
// Once the power is charging, left and right bend the shot instead: arrow keys
// on a keyboard, sliding the thumb on the strike button on a touch screen.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const DEFAULT_AIM = Object.freeze({ yaw: 0, loft: 0.32, curl: 0 });

const CURL_SLIDE = 78; // px of thumb travel for a full bend
const CURL_SLACK = 7;

function createDetachedShotControls() {
  const aim = { ...DEFAULT_AIM };
  const noop = () => {};
  return {
    root: null,
    onPress: noop,
    onRelease: noop,
    getAim: () => ({ yaw: -aim.yaw, loft: aim.loft, curl: -aim.curl }),
    resetAim: noop,
    setPhase: noop,
    setCharging: noop,
    setPower: noop,
    setTiming: noop,
    flash: noop,
    tick: noop,
    dispose: noop,
  };
}

export function createShotControls(stage, documentRef = globalThis.document, windowRef = globalThis.window) {
  // Headless runtimes (tests, prerender) have no DOM to host the controls.
  if (!stage?.appendChild || typeof documentRef?.createElement !== "function") return createDetachedShotControls();
  const root = documentRef.createElement("div");
  root.className = "shot-controls";
  root.dataset.phase = "hidden";
  root.innerHTML = `
    <div class="shot-stick" role="slider" aria-label="射门方向" tabindex="-1">
      <div class="shot-stick-ring">
        <span class="shot-stick-tick is-left"></span><span class="shot-stick-tick is-right"></span>
        <span class="shot-stick-tick is-up"></span><span class="shot-stick-tick is-down"></span>
        <div class="shot-stick-knob"></div>
      </div>
      <span class="shot-stick-label">方向</span>
    </div>
    <div class="shot-power">
      <div class="shot-curl" aria-hidden="true"><i>弧线</i><span class="shot-curl-track"><span class="shot-curl-fill"></span></span></div>
      <div class="shot-power-meter" aria-hidden="true">
        <span class="shot-power-zone is-weak">弱</span>
        <span class="shot-power-zone is-sweet"></span>
        <span class="shot-power-zone is-over">过</span>
        <span class="shot-power-fill"></span>
        <span class="shot-power-lock"></span>
      </div>
      <button class="shot-power-button" type="button" aria-label="按住蓄力，松开起跑射门">
        <span class="shot-timing-ring" aria-hidden="true"></span>
        <strong>射门</strong>
        <small>按住蓄力</small>
      </button>
    </div>
    <div class="shot-keys" aria-hidden="true"><kbd>←</kbd><kbd>→</kbd> <b class="shot-keys-aim">方向</b><b class="shot-keys-curl">弧线</b> · <kbd>↑</kbd><kbd>↓</kbd> 高度 · <kbd>空格</kbd> <b class="shot-keys-space">蓄力</b></div>
    <div class="shot-callout" aria-live="polite"></div>
  `;
  stage.appendChild(root);
  const stick = root.querySelector(".shot-stick");
  const ring = root.querySelector(".shot-stick-ring");
  const knob = root.querySelector(".shot-stick-knob");
  const fill = root.querySelector(".shot-power-fill");
  const lock = root.querySelector(".shot-power-lock");
  const button = root.querySelector(".shot-power-button");
  const timingRing = root.querySelector(".shot-timing-ring");
  const callout = root.querySelector(".shot-callout");
  const smallLabel = button.querySelector("small");
  const curlFill = root.querySelector(".shot-curl-fill");
  const spaceLabel = root.querySelector(".shot-keys-space");

  const aim = { ...DEFAULT_AIM };
  const keys = new Set();
  const curlKeys = new Set();
  let curling = false;
  let slide = null;
  let stickPointer = null;
  let powerPointer = null;
  let enabled = false;
  let calloutTimer = 0;
  const handlers = { press: null, release: null };

  function renderKnob() {
    const r = ring.clientWidth * 0.34 || 30;
    const x = aim.yaw * r;
    const y = -(aim.loft - 0.5) * 2 * r;
    knob.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    stick.setAttribute("aria-valuetext", `左右 ${Math.round(aim.yaw * 100)}，高度 ${Math.round(aim.loft * 100)}`);
  }

  function renderCurl() {
    curlFill.style.transform = `scaleX(${aim.curl.toFixed(3)})`;
    root.classList.toggle("is-curled", Math.abs(aim.curl) > 0.02);
  }

  // From here on left and right bend the ball; a key still held keeps aiming.
  function setCurling(on) {
    curling = on;
    curlKeys.clear();
    root.classList.toggle("is-curling", on);
    spaceLabel.textContent = on ? "松开起跑" : "蓄力";
  }

  // Screen-right and screen-down as the player sees them, also when the page
  // is turned on its side for a phone held upright.
  function onScreen(dx, dy) {
    return stage.dataset?.mobileLandscape === "forced" ? [dy, -dx] : [dx, dy];
  }

  function setFromStick(event) {
    const rect = ring.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const r = rect.width * 0.34;
    let [dx, dy] = onScreen((event.clientX - cx) / r, (event.clientY - cy) / r);
    const m = Math.hypot(dx, dy);
    if (m > 1) {
      dx /= m;
      dy /= m;
    }
    aim.yaw = clamp(dx, -1, 1);
    aim.loft = clamp(0.5 - dy * 0.5, 0, 1);
    renderKnob();
  }

  function onStickDown(event) {
    if (!enabled) return;
    event.preventDefault();
    event.stopPropagation();
    stickPointer = event.pointerId;
    stick.setPointerCapture?.(event.pointerId);
    stick.classList.add("is-active");
    setFromStick(event);
  }
  function onStickMove(event) {
    if (event.pointerId !== stickPointer) return;
    event.preventDefault();
    setFromStick(event);
  }
  function onStickUp(event) {
    if (event.pointerId !== stickPointer) return;
    stickPointer = null;
    stick.classList.remove("is-active");
  }
  function onPowerDown(event) {
    if (!enabled) return;
    event.preventDefault();
    event.stopPropagation();
    powerPointer = event.pointerId;
    button.setPointerCapture?.(event.pointerId);
    button.classList.add("is-pressed");
    slide = { x: event.clientX, y: event.clientY, curl: aim.curl, moved: false };
    handlers.press?.("pointer");
  }
  function onPowerMove(event) {
    if (event.pointerId !== powerPointer || !slide || !curling || !enabled) return;
    const [dx] = onScreen(event.clientX - slide.x, event.clientY - slide.y);
    if (!slide.moved && Math.abs(dx) < CURL_SLACK) return;
    slide.moved = true;
    aim.curl = clamp(slide.curl + (dx - Math.sign(dx) * CURL_SLACK) / CURL_SLIDE, -1, 1);
    renderCurl();
  }
  function onPowerUp(event) {
    if (event.pointerId !== powerPointer) return;
    powerPointer = null;
    button.classList.remove("is-pressed");
    handlers.release?.("pointer");
  }
  const KEY_LEFT = ["ArrowLeft", "KeyA"];
  const KEY_RIGHT = ["ArrowRight", "KeyD"];
  const KEY_UP = ["ArrowUp", "KeyW"];
  const KEY_DOWN = ["ArrowDown", "KeyS"];
  const KEY_SHOOT = ["Space", "Enter", "KeyJ", "KeyK"];
  function onKeyDown(event) {
    if (!enabled) return;
    const code = event.code;
    if ([...KEY_LEFT, ...KEY_RIGHT, ...KEY_UP, ...KEY_DOWN, ...KEY_SHOOT].includes(code)) event.preventDefault();
    if (KEY_SHOOT.includes(code)) {
      if (!event.repeat) {
        button.classList.add("is-pressed");
        handlers.press?.("key");
      }
      return;
    }
    if (keys.has(code)) return;
    (curling && (KEY_LEFT.includes(code) || KEY_RIGHT.includes(code)) ? curlKeys : keys).add(code);
  }
  function onKeyUp(event) {
    const code = event.code;
    if (KEY_SHOOT.includes(code)) {
      button.classList.remove("is-pressed");
      if (enabled) handlers.release?.("key");
      return;
    }
    keys.delete(code);
    curlKeys.delete(code);
  }

  stick.addEventListener("pointerdown", onStickDown);
  stick.addEventListener("pointermove", onStickMove);
  stick.addEventListener("pointerup", onStickUp);
  stick.addEventListener("pointercancel", onStickUp);
  button.addEventListener("pointerdown", onPowerDown);
  button.addEventListener("pointermove", onPowerMove);
  button.addEventListener("pointerup", onPowerUp);
  button.addEventListener("pointercancel", onPowerUp);
  button.addEventListener("contextmenu", (e) => e.preventDefault());
  windowRef?.addEventListener?.("keydown", onKeyDown);
  windowRef?.addEventListener?.("keyup", onKeyUp);

  function tick(dt) {
    calloutTimer = Math.max(0, calloutTimer - dt);
    if (!calloutTimer) callout.classList.remove("is-visible");
    if (enabled && curlKeys.size) {
      const turn = (KEY_RIGHT.some((k) => curlKeys.has(k)) ? 1 : 0) - (KEY_LEFT.some((k) => curlKeys.has(k)) ? 1 : 0);
      aim.curl = clamp(aim.curl + turn * 2.2 * dt, -1, 1);
      renderCurl();
    }
    if (!enabled || !keys.size) return;
    const rate = 1.25 * dt;
    if (KEY_LEFT.some((k) => keys.has(k))) aim.yaw = clamp(aim.yaw - rate, -1, 1);
    if (KEY_RIGHT.some((k) => keys.has(k))) aim.yaw = clamp(aim.yaw + rate, -1, 1);
    if (KEY_UP.some((k) => keys.has(k))) aim.loft = clamp(aim.loft + rate * 0.8, 0, 1);
    if (KEY_DOWN.some((k) => keys.has(k))) aim.loft = clamp(aim.loft - rate * 0.8, 0, 1);
    renderKnob();
  }

  return {
    root,
    onPress(fn) {
      handlers.press = fn;
    },
    onRelease(fn) {
      handlers.release = fn;
    },
    getAim() {
      // The stick is drawn from the player's view behind the ball: screen-right
      // is the goal's right side, which is world -X.
      return { yaw: -aim.yaw, loft: aim.loft, curl: -aim.curl };
    },
    resetAim() {
      aim.yaw = DEFAULT_AIM.yaw;
      aim.loft = DEFAULT_AIM.loft;
      aim.curl = DEFAULT_AIM.curl;
      setCurling(false);
      renderKnob();
      renderCurl();
    },
    setCharging(on) {
      setCurling(on);
      if (!on) aim.curl = 0;
      smallLabel.textContent = on ? "左右滑加弧线" : "按住蓄力";
      renderCurl();
    },
    setPhase(phase) {
      enabled = phase === "aim" || phase === "runup";
      root.dataset.phase = phase;
      if (!enabled) {
        keys.clear();
        setCurling(false);
        stickPointer = null;
        powerPointer = null;
        button.classList.remove("is-pressed");
        stick.classList.remove("is-active");
      }
      if (phase === "runup") spaceLabel.textContent = "触球时再按";
      smallLabel.textContent = phase === "runup" ? "看准时机再按" : "按住蓄力";
      renderKnob();
    },
    setPower(power, locked) {
      const p = clamp(power, 0, 1);
      fill.style.transform = `scaleX(${p.toFixed(3)})`;
      root.style.setProperty("--shot-power", p.toFixed(3));
      lock.style.left = (p * 100).toFixed(1) + "%";
      root.classList.toggle("is-locked", Boolean(locked));
      root.classList.toggle("is-over", p > 0.82);
      root.classList.toggle("is-sweet", p >= 0.55 && p <= 0.82);
    },
    setTiming(remaining, window) {
      // Ring closes onto the button exactly at the moment of contact.
      if (remaining == null) {
        timingRing.style.opacity = "0";
        timingRing.classList.remove("is-hot");
        return;
      }
      const k = clamp(remaining / window, 0, 1);
      timingRing.style.opacity = remaining < -0.15 ? "0" : "1";
      timingRing.style.transform = `scale(${(1 + k * 1.1).toFixed(3)})`;
      timingRing.classList.toggle("is-hot", Math.abs(remaining) < 0.06);
    },
    flash(text, tone = "info", duration = 1.1) {
      callout.textContent = text;
      callout.dataset.tone = tone;
      callout.classList.remove("is-visible");
      void callout.offsetWidth;
      callout.classList.add("is-visible");
      calloutTimer = duration;
    },
    tick,
    dispose() {
      windowRef?.removeEventListener?.("keydown", onKeyDown);
      windowRef?.removeEventListener?.("keyup", onKeyUp);
      root.remove();
    },
  };
}
