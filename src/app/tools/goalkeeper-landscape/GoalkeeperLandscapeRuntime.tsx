"use client";

import { useEffect } from "react";
import { setKeeperBootState } from "../../../../tool-sources/goalkeeper-landscape/src/ui/boot-state";

export const GOALKEEPER_SCRIPT_SRC = "/tools/goalkeeper-landscape/assets/index-Cv_0ntym.js";
const gameBase = "/tools/goalkeeper-landscape/";
let workingEntry = GOALKEEPER_SCRIPT_SRC;
let workingStyle: string | undefined;

function restoreStylesheet() {
  const link = document.getElementById("goalkeeperStylesheet") as HTMLLinkElement | null;
  if (link && workingStyle && link.getAttribute("href") !== workingStyle) link.href = workingStyle;
}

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
    const controller = new AbortController();
    const active = () => gameWindow.goalkeeperActiveMountId === mountId;
    restoreStylesheet();
    let script: HTMLScriptElement;
    function load(src: string, retried = false) {
      script = document.createElement("script");
      script.type = "module";
      script.crossOrigin = "anonymous";
      script.src = src;
      script.onload = () => {
        if (!active()) return;
        if (!gameWindow.mountGoalkeeperGame) return setKeeperBootState(stage, "asset");
        workingEntry = src;
        void gameWindow.mountGoalkeeperGame(mountId);
      };
      script.onerror = async () => {
        if (!active()) return;
        if (retried) return setKeeperBootState(stage, "asset");
        const timeout = window.setTimeout(() => controller.abort(), 6000);
        try {
          const response = await fetch(gameBase + "runtime-assets.json", {cache: "no-store", signal: controller.signal});
          if (!response.ok) throw new Error("No current release");
          const entry = (await response.json())?.["index.html"];
          if (!entry?.isEntry || typeof entry.file !== "string" || !/^assets\/index-[\w-]+\.js$/.test(entry.file))
            throw new Error("No current entry");
          if (!active()) return;
          const css = entry.css?.[0];
          if (typeof css === "string" && /^assets\/index-[\w-]+\.css$/.test(css)) {
            workingStyle = gameBase + css;
            restoreStylesheet();
          }
          script.remove();
          const next = gameBase + entry.file;
          // A failed module URL stays failed in this document. Retry it once with
          // a stable alternate URL, then reuse the successful module on SPA re-entry.
          load(src.split("?")[0] === next ? next + "?recover=1" : next, true);
        } catch {
          if (active()) setKeeperBootState(stage, "asset");
        } finally {
          window.clearTimeout(timeout);
        }
      };
      document.body.appendChild(script);
    }
    load(workingEntry);

    return () => {
      if (gameWindow.goalkeeperActiveMountId === mountId) {
        delete gameWindow.goalkeeperActiveMountId;
      }
      disposeGoalkeeperRuntime(gameWindow, mountId);
      controller.abort();
      script.onload = null;
      script.onerror = null;
      script.remove();
    };
  }, []);

  return null;
}
