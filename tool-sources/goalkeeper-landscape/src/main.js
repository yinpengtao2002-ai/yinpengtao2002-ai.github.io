import { createThreeGameRuntime } from "./game/three-game-runtime.js";
import { setKeeperBootState } from "./ui/boot-state.js";
import {
  claimGoalkeeperMount,
  installGoalkeeperRuntime,
  releaseGoalkeeperMount,
} from "./game/runtime-mount-guard.js";
import {
  requestLandscapeOrientation,
  syncMobileLandscape,
} from "./ui/mobile-landscape.js";

async function mountGoalkeeperGame(mountId) {
  if (window.goalkeeperActiveMountId !== mountId) return;
  const canvas = document.getElementById("gameCanvas");
  const stage = document.getElementById("stage");
  if (!stage || !canvas) return;
  window.goalkeeperBootStatus = "boot";
  setKeeperBootState(stage, "loading");
  delete window.goalkeeperBootError;
  try {
    syncMobileLandscape(stage, window);
    void requestLandscapeOrientation(window, stage);
    const runtime = await createThreeGameRuntime({ canvas, stage, documentRef: document, windowRef: window });
    if (!installGoalkeeperRuntime(window, mountId, runtime, canvas)) return;
    runtime.start();
    window.goalkeeperBootStatus = "started";
    setKeeperBootState(stage, "ready");
  } catch (error) {
    if (window.goalkeeperActiveMountId !== mountId) return;
    setKeeperBootState(stage, window.goalkeeperBootStatus === "three-scene" ? "graphics" : "engine");
    releaseGoalkeeperMount(window, mountId);
    window.goalkeeperBootStatus = "failed";
    window.goalkeeperBootError = String(error?.stack || error?.message || error);
    console.error("Failed to start goalkeeper runtime", error);
  }
}

// A module is evaluated once per document. Re-entering the Next route mounts
// fresh match state, but reuses the same Three.js and WebAssembly module.
window.mountGoalkeeperGame = mountGoalkeeperGame;
if (document.body.hasAttribute("data-goalkeeper-standalone")) {
  void mountGoalkeeperGame(claimGoalkeeperMount(window, "standalone-goalkeeper"));
}
