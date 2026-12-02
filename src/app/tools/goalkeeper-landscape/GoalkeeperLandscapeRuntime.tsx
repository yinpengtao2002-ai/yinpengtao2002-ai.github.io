"use client";

import { useEffect } from "react";
import { setKeeperBootState } from "../../../../tool-sources/goalkeeper-landscape/src/ui/boot-state";

export const GOALKEEPER_SCRIPT_SRC = "/tools/goalkeeper-landscape/assets/index-Cv_0ntym.js";

type GoalkeeperGameWindow = Window & {
  mountGoalkeeperGame?: (mountId: string) => Promise<void>;
  goalkeeperActiveMountId?: string;
  goalkeeperRuntime?: {
    dispose?: () => void;
  };
  goalkeeperRuntimeMountId?: string;
};

function disposeGoalkeeperRuntime(gameWindow: GoalkeeperGameWindow, mountId?: string) {
  if (mountId && gameWindow.goalkeeperRuntimeMountId !== mountId) return;
  const runtime = gameWindow.goalkeeperRuntime;
  runtime?.dispose?.();
  if (gameWindow.goalkeeperRuntime === runtime) delete gameWindow.goalkeeperRuntime;
  if (!mountId || gameWindow.goalkeeperRuntimeMountId === mountId) {
    delete gameWindow.goalkeeperRuntimeMountId;
  }
}

export default function GoalkeeperLandscapeRuntime() {
  useEffect(() => {
    const gameWindow = window as GoalkeeperGameWindow;
    disposeGoalkeeperRuntime(gameWindow);
    const mountId = globalThis.crypto?.randomUUID?.() ?? `goalkeeper-${Date.now()}-${Math.random()}`;
    gameWindow.goalkeeperActiveMountId = mountId;
    const stage = document.getElementById("stage");
    setKeeperBootState(stage, "loading");
    const script = document.createElement("script");
    script.type = "module";
    script.crossOrigin = "anonymous";
    script.src = GOALKEEPER_SCRIPT_SRC;
    const downloadFailed = () => {
      if (gameWindow.goalkeeperActiveMountId === mountId) setKeeperBootState(stage, "asset");
    };
    script.onerror = downloadFailed;
    script.onload = () => {
      if (gameWindow.goalkeeperActiveMountId !== mountId) return;
      if (gameWindow.mountGoalkeeperGame) void gameWindow.mountGoalkeeperGame(mountId);
      else downloadFailed();
    };
    document.body.appendChild(script);

    return () => {
      if (gameWindow.goalkeeperActiveMountId === mountId) {
        delete gameWindow.goalkeeperActiveMountId;
      }
      disposeGoalkeeperRuntime(gameWindow, mountId);
      script.onload = null;
      script.onerror = null;
      script.remove();
    };
  }, []);

  return null;
}
