// Broadcast-style replay chrome: letterbox, REPLAY badge, camera name, progress,
// skip, and a "watch again" button that stays available between kicks.

export function createReplayOverlay(stage, documentRef = globalThis.document) {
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
    <button class="replay-skip" type="button">跳过 ›</button>
  `;
  const again = documentRef.createElement("button");
  again.className = "replay-again";
  again.type = "button";
  again.innerHTML = `<span aria-hidden="true">↺</span> 看回放`;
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
      again.classList.toggle("is-visible", Boolean(visible));
    },
    dispose() {
      root.remove();
      again.remove();
    },
  };
}
