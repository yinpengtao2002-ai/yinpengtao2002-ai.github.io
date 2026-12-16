// Opens the canvas's WebGL2 context before Three.js asks for it. Three.js then
// gets this same context back from `canvas.getContext`.
const FULL = {
  alpha: true,
  depth: true,
  stencil: false,
  antialias: true,
  premultipliedAlpha: true,
  preserveDrawingBuffer: false,
  powerPreference: "high-performance",
  failIfMajorPerformanceCaveat: false,
};
// Some weak GPUs and drivers only refuse the multisampled, high-power context.
const REDUCED = { ...FULL, antialias: false, powerPreference: "default" };

function failureState(reason, windowRef) {
  // Chrome and Edge: "disabled by enterprise policy or commandline switch".
  if (/enterprise policy/i.test(reason)) return "graphics-policy";
  if (!windowRef.WebGL2RenderingContext) return "graphics-outdated";
  return "graphics";
}

export function openGraphicsContext(canvas, windowRef = window) {
  let reason = "";
  const onError = (event) => { reason = event.statusMessage || reason; };
  canvas.addEventListener("webglcontextcreationerror", onError);
  try {
    const context = canvas.getContext("webgl2", FULL) || canvas.getContext("webgl2", REDUCED);
    if (context) return context;
  } finally {
    canvas.removeEventListener("webglcontextcreationerror", onError);
  }
  const error = new Error("WebGL2 is unavailable" + (reason ? ": " + reason : ""));
  error.bootState = failureState(reason, windowRef);
  throw error;
}
