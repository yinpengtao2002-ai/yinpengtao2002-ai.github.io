import { INK, WALL } from "./poses.js";
import { fadeSections, lerp, MOBILE_WIDTH, resetStage, scrollTarget, wallProgress } from "./shared.js";

/**
 * 没有显卡加速时的首页：同一个 3D 场景预先录成视频（scripts/capture-home-film.mjs）。
 * 停在某一屏时循环播 loop-N；滚动时按进度拖动 move-N，它每一帧都是关键帧，正反拖都跟手。
 */
const FILES = "/videos/home";
const mix = (from, to, t) => {
    const channel = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return `rgb(${[0, 1, 2].map((i) => Math.round(lerp(channel(from, i), channel(to, i), t))).join(" ")})`;
};

export const canPlayFilm = () => innerWidth > MOBILE_WIDTH
    && !matchMedia("(prefers-reduced-motion: reduce)").matches
    && document.createElement("video").canPlayType('video/mp4; codecs="avc1.640020"') !== "";

export function mountHomeFilm(root, onCrash) {
    const host = root.querySelector("[data-stage-canvas]");
    const sections = [...root.querySelectorAll("section")];
    const listeners = new AbortController();
    const clips = new Map();
    let shown = null, frame = 0, last = 0;
    let current = scrollTarget(sections, innerHeight);
    host.replaceChildren();

    function clip(name) {
        let video = clips.get(name);
        if (video) return video;
        video = document.createElement("video");
        Object.assign(video, { muted: true, playsInline: true, loop: name.startsWith("loop"), preload: "auto", src: `${FILES}/${name}.mp4` });
        video.addEventListener("error", () => onCrash?.(video.error), { signal: listeners.signal });
        host.append(video);
        clips.set(name, video);
        return video;
    }
    const ready = (video) => video.readyState >= 2;

    function show(video) {
        if (shown === video) return;
        if (shown) shown.style.opacity = "0";
        shown?.pause();
        video.style.opacity = "1";
        shown = video;
    }

    function render(now) {
        frame = requestAnimationFrame(render);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const goTo = scrollTarget(sections, innerHeight);
        current += (goTo - current) * (1 - Math.exp(-dt * 7));
        if (Math.abs(goTo - current) < 0.002) current = goTo;

        const i = Math.min(Math.floor(current), sections.length - 2), progress = current - i;
        const resting = Number.isInteger(current);
        const video = clip(resting ? `loop-${current}` : `move-${i}`);
        if (ready(video)) {
            if (resting && shown !== video) {
                video.currentTime = 0;
                video.play().catch(() => {});
            }
            if (!resting && !video.seeking) {
                const time = progress * (video.duration - 1 / 30) + 0.001;
                if (Math.abs(time - video.currentTime) > 1 / 60) video.currentTime = time;
            }
            show(video);
            // 眼前这段能放了，再去下载相邻的
            if (resting) for (const name of [`move-${current}`, `loop-${current + 1}`, `move-${current - 1}`, `loop-${current - 1}`]) {
                const n = Number(name.slice(5));
                if (n >= 0 && n < sections.length - (name.startsWith("move") ? 1 : 0)) clip(name);
            }
        }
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
            video.remove();
        }
        resetStage(root, sections);
    };
}
