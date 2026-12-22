// Broadcast-style replay chrome: letterbox, REPLAY badge, camera name, progress,
// skip (button or space bar), and a "watch again" button (or R) that stays available between kicks.

const icon = (shapes) => `<i class="replay-button-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${shapes}</svg></i>`;
const SKIP_ICON = icon('<path class="is-solid" d="M5 6.5v11l7-5.5zM12.5 6.5v11l7-5.5z"/>');
const AGAIN_ICON = icon('<g class="is-turning"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></g><path class="is-solid" d="M10.2 8.8v6.4l5.1-3.2z"/>');

export function createReplayOverlay(
  stage,
  documentRef = globalThis.document,
  windowRef = globalThis.window,
  { keysEnabled = () => true } = {},
) {
  if (!stage?.appendChild || typeof documentRef?.createElement !== "function") {
    const noop = () => {};
    return { onSkip: noop, onAgain: noop, show: noop, hide: noop, update: noop, setAgainVisible: noop, dispose: noop };
  }
  const root = documentRef.createElement("div");
  root.className = "replay-overlay";
  root.dataset.state = "idle";
  root.innerHTML = `
    <div class="replay-letterbox is-top"></div>
    <div class="replay-letterbox is-bottom"></div>
    <div class="replay-cut"></div>
    <div class="replay-chrome">
      <div class="replay-badge"><i></i><strong>REPLAY</strong><span>回放</span></div>
      <div class="replay-camera" aria-live="polite"></div>
      <div class="replay-outcome"></div>
      <div class="replay-slowmo">慢镜头</div>
    </div>
    <div class="replay-progress"><span></span></div>
    <button class="replay-button replay-skip" type="button" aria-keyshortcuts="Space">${SKIP_ICON}<span>跳过</span><kbd aria-hidden="true">空格</kbd></button>
  `;
  const again = documentRef.createElement("button");
  again.className = "replay-button replay-again";
  again.type = "button";
  again.innerHTML = `${AGAIN_ICON}<span>看回放</span><kbd aria-hidden="true">R</kbd>`;
  again.setAttribute("aria-keyshortcuts", "R");
  again.setAttribute("aria-label", "再看一次这一脚的回放");
  stage.appendChild(root);
  stage.appendChild(again);
  const cameraLabel = root.querySelector(".replay-camera");
  const progress = root.querySelector(".replay-progress span");
  const skip = root.querySelector(".replay-skip");
  const cut = root.querySelector(".replay-cut");
  const slowmo = root.querySelector(".replay-slowmo");
  const outcomeTag = root.querySelector(".replay-outcome");
  const handlers = { skip: null, again: null };
  skip.addEventListener("click", (event) => {
    event.stopPropagation();
    handlers.skip?.();
  });
  again.addEventListener("click", (event) => {
    event.stopPropagation();
    handlers.again?.();
  });
  for (const el of [skip, again]) {
    el.addEventListener("pointerdown", (event) => event.stopPropagation());
  }
  // The space bar also charges and strikes the player's own kick, so the press
  // that skips a replay is swallowed whole, release included. Repeats of a key
  // still held from the strike must not skip the replay that follows it.
  let skipKeyHeld = false;
  let againVisible = false;
  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === "KeyR" && !event.repeat && againVisible && keysEnabled()) handlers.again?.();
    if (event.code !== "Space") return;
    const playing = root.dataset.state === "playing" && keysEnabled();
    if (!playing && !(skipKeyHeld && event.repeat)) {
      skipKeyHeld = false;
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    skipKeyHeld = true;
    handlers.skip?.();
  }
  function onKeyUp(event) {
    if (event.code !== "Space" || !skipKeyHeld) return;
    skipKeyHeld = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  windowRef?.addEventListener?.("keydown", onKeyDown, true);
  windowRef?.addEventListener?.("keyup", onKeyUp, true);
  let lastShot = -1;
  return {
    onSkip(fn) {
      handlers.skip = fn;
    },
    onAgain(fn) {
      handlers.again = fn;
    },
    show(info = {}) {
      const label = info.outcome === "goal" ? "进球" : info.outcome === "save" ? (info.held ? "抱住" : "扑出") : info.outcome === "miss" ? "打偏" : "";
      outcomeTag.textContent = label;
      outcomeTag.dataset.outcome = info.outcome || "";
      outcomeTag.hidden = !label;
      root.dataset.state = "playing";
      lastShot = -1;
      stage.dataset.replay = "playing";
    },
    hide() {
      root.dataset.state = "idle";
      stage.dataset.replay = "idle";
    },
    update(status) {
      if (!status) return;
      cameraLabel.textContent = status.shotName || "";
      progress.style.transform = `scaleX(${(status.progress || 0).toFixed(3)})`;
      slowmo.classList.toggle("is-visible", Boolean(status.slowMotion));
      if (status.shotIndex !== lastShot) {
        lastShot = status.shotIndex;
        cut.classList.remove("is-cut");
        void cut.offsetWidth;
        cut.classList.add("is-cut");
        cameraLabel.classList.remove("is-new");
        void cameraLabel.offsetWidth;
        cameraLabel.classList.add("is-new");
      }
    },
    setAgainVisible(visible) {
      againVisible = Boolean(visible);
      again.classList.toggle("is-visible", againVisible);
    },
    dispose() {
      windowRef?.removeEventListener?.("keydown", onKeyDown, true);
      windowRef?.removeEventListener?.("keyup", onKeyUp, true);
      root.remove();
      again.remove();
    },
  };
}
