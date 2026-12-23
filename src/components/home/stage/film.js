import { INK, WALL } from "./poses.js";
import { fadeSections, lerp, MOBILE_WIDTH, resetStage, scrollTarget, wallProgress } from "./shared.js";

/**
 * 没有显卡加速时的首页：同一个 3D 场景预先录成视频（scripts/capture-home-film.mjs）。
 * 停在某一屏时循环播 loop-N；滚动时按进度拖动 move-N，它每一帧都是关键帧，正反拖都跟手。
 * 还没下载到的先放静态画面，画面和文字始终是同一屏。
 */
const FILES = "/videos/home";
/** 开场循环里，小球和静态画面在同一个位置的时刻（秒）。从静态画面接上去时从这里开始放，看不出切换。 */
const HERO_START = 2.867;
const mix = (from, to, t) => {
    const channel = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return `rgb(${[0, 1, 2].map((i) => Math.round(lerp(channel(from, i), channel(to, i), t))).join(" ")})`;
};

export const canPlayFilm = () => innerWidth > MOBILE_WIDTH
    && !matchMedia("(prefers-reduced-motion: reduce)").matches
    && document.createElement("video").canPlayType('video/mp4; codecs="avc1.640020"') !== "";

/** 从眼前这屏开始，由近到远：先是停住时看的循环，再是往下、往上滚的过场。 */
function downloadOrder(at, screens) {
    const names = [`loop-${at}`];
    for (let step = 0; step < screens; step++) {
        names.push(`move-${at + step}`, `loop-${at + step + 1}`, `move-${at - step - 1}`, `loop-${at - step - 1}`);
    }
    return names.filter((name) => {
        const n = Number(name.slice(5));
        return n >= 0 && n < screens - (name.startsWith("move") ? 1 : 0);
    });
}

export function mountHomeFilm(root, onCrash) {
    const host = root.querySelector("[data-stage-canvas]");
    const sections = [...root.querySelectorAll("section")];
    const listeners = new AbortController();
    const clips = new Map(), urls = [];
    // next 是正在跳到起点、还没露出来的循环
    let shown = null, next = null, frame = 0, last = 0, downloading = false, retryAt = 0;
    let current = scrollTarget(sections, innerHeight);
    host.replaceChildren();

    // 每屏一张和动画同构图的静态画面。动画还没下载完就先看它，画面不会停在上一屏
    const stills = sections.map((section) => {
        const still = new Image();
        still.alt = "";
        still.src = section.querySelector("picture > img").src;
        host.append(still);
        return still;
    });

    // 一段一段整个下载好再用：网慢时先保证眼前这段，拖动时也不用等网络
    async function download() {
        const name = downloadOrder(Math.round(current), sections.length).find((candidate) => !clips.has(candidate));
        if (!name || downloading || performance.now() < retryAt) return;
        downloading = true;
        try {
            const response = await fetch(`${FILES}/${name}.mp4`, { signal: listeners.signal });
            if (!response.ok) throw new Error(`${name}: ${response.status}`);
            const url = URL.createObjectURL(await response.blob());
            urls.push(url);
            const video = document.createElement("video");
            Object.assign(video, { muted: true, playsInline: true, loop: name.startsWith("loop"), preload: "auto", src: url });
            video.addEventListener("error", () => onCrash?.(video.error), { signal: listeners.signal });
            host.append(video);
            clips.set(name, video);
        } catch {
            retryAt = performance.now() + 3000;
        } finally {
            downloading = false;
        }
    }
    const ready = (media) => media && (media instanceof HTMLImageElement ? media.complete && media.naturalWidth > 0 : media.readyState >= 2);

    // 新画面盖在旧画面上淡入，盖满了旧的才撤，中间不会透出底色
    let layer = 0;
    function show(media) {
        if (shown === media) return;
        const before = shown;
        before?.pause?.();
        media.style.zIndex = String(++layer);
        media.style.opacity = "1";
        shown = media;
        next = null;
        if (before) setTimeout(() => { if (shown !== before) before.style.opacity = "0"; }, 200);
    }

    function render(now) {
        frame = requestAnimationFrame(render);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const goTo = scrollTarget(sections, innerHeight);
        current += (goTo - current) * (1 - Math.exp(-dt * 7));
        if (Math.abs(goTo - current) < 0.002) current = goTo;
        download();

        const i = Math.min(Math.floor(current), sections.length - 2), progress = current - i;
        const resting = Number.isInteger(current);
        const video = clips.get(resting ? `loop-${current}` : `move-${i}`), still = stills[Math.round(current)];
        if (ready(video)) {
            if (resting) {
                if (shown !== video && next !== video) {
                    next = video;
                    video.currentTime = current === 0 && shown === still ? HERO_START : 0;
                    video.play().catch(() => {});
                }
                if (!video.seeking) show(video);
            } else {
                const time = progress * (video.duration - 1 / 30) + 0.001, behind = Math.abs(time - video.currentTime);
                if (!video.seeking && behind > 1 / 60) video.currentTime = time;
                // 刚换上这段过场时，等它跳到对的位置再露出来
                if (shown === video || !video.seeking) show(video);
            }
        } else if (ready(still)) show(still);
        if (!shown) return;
        const wall = wallProgress(progress);
        root.style.setProperty("--stage-bg", mix(WALL[i], WALL[i + 1], wall));
        root.style.setProperty("--stage-ink", mix(INK[i], INK[i + 1], wall));
        fadeSections(sections, current);
        if (root.dataset.stage !== "on") {
            root.dataset.stageMode = "film";
            root.dataset.stage = "on";
        }
    }
    frame = requestAnimationFrame(render);

    return () => {
        cancelAnimationFrame(frame);
        listeners.abort();
        for (const video of clips.values()) {
            video.removeAttribute("src");
            video.load();
        }
        urls.forEach((url) => URL.revokeObjectURL(url));
        host.replaceChildren();
        resetStage(root, sections);
    };
}
