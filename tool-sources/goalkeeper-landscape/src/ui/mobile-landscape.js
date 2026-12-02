function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function shouldForceMobileLandscape(windowRef) {
  var width = windowRef?.innerWidth || 0;
  var height = windowRef?.innerHeight || 0;
  var coarsePointer = Boolean(windowRef?.matchMedia?.("(pointer: coarse)")?.matches);
  var touchPoints = Number(windowRef?.navigator?.maxTouchPoints || 0);
  return Boolean(width && height && width < height && (coarsePointer || touchPoints > 0));
}

export function syncMobileLandscape(stage, windowRef) {
  var shouldForce = shouldForceMobileLandscape(windowRef);
  if (stage?.dataset) {
    stage.dataset.mobileLandscape = shouldForce ? "forced" : "native";
  }
  return shouldForce;
}

export function getStageRenderBounds(stage, fallback = { width: 1280, height: 720 }) {
  var rect = stage?.getBoundingClientRect?.() || {};
  return {
    width: stage?.clientWidth || rect.width || fallback.width,
    height: stage?.clientHeight || rect.height || fallback.height,
  };
}

export function mapClientPointToStage(event, element) {
  var rect = element.getBoundingClientRect();
  var rawX = event.clientX - rect.left;
  var rawY = event.clientY - rect.top;

  if (element.dataset?.mobileLandscape === "forced") {
    var width = element.clientWidth || rect.height;
    var height = element.clientHeight || rect.width;
    return {
      x: clamp(rawY, 0, width),
      y: clamp(height - rawX, 0, height),
    };
  }

  return {
    x: rawX,
    y: rawY,
  };
}

export async function requestLandscapeOrientation(windowRef, stage) {
  if (!shouldForceMobileLandscape(windowRef)) {
    if (stage?.dataset) stage.dataset.mobileLandscape = "native";
    return false;
  }

  var orientation = windowRef?.screen?.orientation;
  syncMobileLandscape(stage, windowRef);

  var documentRef = windowRef?.document;
  // Browsers remove transforms from the fullscreen element itself. Keep the
  // rotated stage inside it when the OS cannot (or won't) rotate the display.
  var root = documentRef?.documentElement;
  var fullscreenTarget = root?.requestFullscreen || root?.webkitRequestFullscreen ? root : stage;
  var requestFullscreen = fullscreenTarget?.requestFullscreen || fullscreenTarget?.webkitRequestFullscreen;
  var hasFullscreen = Boolean(documentRef?.fullscreenElement || documentRef?.webkitFullscreenElement);

  if (!hasFullscreen && requestFullscreen) {
    try {
      await requestFullscreen.call(fullscreenTarget);
    } catch {
      // Some browsers permit orientation lock without fullscreen.
    }
  }

  if (!orientation?.lock) return false;
  try {
    await orientation.lock("landscape");
    syncMobileLandscape(stage, windowRef);
    return true;
  } catch {
    syncMobileLandscape(stage, windowRef);
    return false;
  }
}
