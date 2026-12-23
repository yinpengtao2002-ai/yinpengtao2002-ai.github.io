/** 3D 版（scene.js）和视频版（film.js）共用的滚动换屏逻辑。这个文件不依赖 three。 */

export const MOBILE_WIDTH = 768;

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ease = (t) => { const x = clamp(t, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); };

/** 现在滚到第几屏，小数部分是换屏进度。 */
export function scrollTarget(sections, height) {
    const tops = sections.map((section) => section.getBoundingClientRect().top);
    for (let i = 0; i < tops.length - 1; i++) {
        const start = tops[i + 1] - height * 0.98, end = tops[i + 1] - height * 0.12;
        if (start > 0) return i;
        if (end > 0) return i + start / (start - end);
    }
    return tops.length - 1;
}

/** 换屏时墙面颜色走到哪一步。 */
export const wallProgress = (progress) => ease((progress - 0.12) / 0.6);

/** 文字随换屏淡入淡出。 */
export function fadeSections(sections, current) {
    sections.forEach((section, n) => {
        const away = current - n;
        section.style.opacity = String(away > 0 ? 1 - ease((away - 0.06) / 0.3) : ease((away + 0.45) / 0.35));
    });
}

export function resetStage(root, sections) {
    root.style.removeProperty("--stage-bg");
    root.style.removeProperty("--stage-ink");
    for (const section of sections) section.style.opacity = "";
    for (const name of ["stage", "stageTier", "stageMode"]) delete root.dataset[name];
}

/** 有显卡加速才跑实时 3D；被禁用或只能靠处理器硬算的，改放录好的动画。 */
export function hasGraphicsAcceleration() {
    // 手机和平板都有显卡，省掉一次试探；真建不起来时 HomeStage 会退回静态画面
    if (matchMedia("(hover: none) and (pointer: coarse)").matches) return true;
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return !/swiftshader|llvmpipe|basic render|software|warp/i.test(name);
}
