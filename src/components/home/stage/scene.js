import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createBackdropGeometry, createBlockGeometries, createTray } from "./blocks.js";
import { createLightPattern } from "./light.js";
import {
    BRIDGE_HOPS, BRIDGE_LABELS, CAMERAS, CHART_KINDS, chartPose, HERO_HOP, heroHops, hopAlong, INK, LETTERS, LIGHTS, MOBILE_DISTANCE, MOBILE_SHIFT_Y, SCENE, scenePoses, SHIFT_X, SHIFT_Y, WALL,
} from "./poses.js";
import { clamp, ease, fadeSections, lerp, MOBILE_WIDTH, resetStage, scrollTarget, wallProgress } from "./shared.js";

const PI = Math.PI;
const CAR_BODY = ["slab", "B", "d2", "half", "d4"];
const CAR_PARTS = [...CAR_BODY, "w1", "w2", "w3", "w4"];
const KEEPER = ["d4", "d3", "w1", "d2", "d1"];
const ENVELOPE = ["card", "flap", "seal"];
const BRIDGE_ORDER = ["A", "d1", "d2", "d3", "d4", "B"];
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/**
 * 四档画质：[最高像素比, 主灯阴影图, 光斑图, 软阴影, 补光也投影子]。
 * 跑不动就往下换；最后一档还慢就交给录好的动画（film.js）。
 * 手机屏幕小，阴影图减半看不出差别，像素比则要保住，不然一眼就糊。
 */
const DESKTOP_TIERS = [[2, 2048, 1024, true, true], [1.25, 1024, 768, true, true], [1, 1024, 512, false, false], [0.55, 512, 256, false, false]];
const PHONE_TIERS = [[2, 1024, 768, true, true], [1.6, 1024, 512, true, false], [1.25, 512, 512, false, false], [1, 512, 256, false, false]];
const LAST_TIER = DESKTOP_TIERS.length - 1;
/** 画面淡入要多久（秒，和 HomeStage.module.css 一致）。这段时间里积木保持静态画面的样子，淡完才动起来。 */
const REVEAL = 0.4;

function noiseTexture(size, value) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d");
    const image = context.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
        const v = value(i % size, Math.floor(i / size));
        image.data.set([v, v, v, 255], i * 4);
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
}

/** 图表底板上的标题和网格线。 */
function createChartFace() {
    const canvas = document.createElement("canvas");
    canvas.width = 1540;
    canvas.height = 980;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 2.8),
        new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.7, depthWrite: false }),
    );
    mesh.position.z = 0.18;
    mesh.receiveShadow = true;
    return {
        mesh,
        draw({ title, grid }) {
            const c = canvas.getContext("2d");
            c.clearRect(0, 0, canvas.width, canvas.height);
            c.fillStyle = "#1b1a17";
            c.font = '600 64px "PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",sans-serif';
            c.textBaseline = "top";
            c.fillText(title, 44, 30);
            c.strokeStyle = "rgba(27,26,23,.16)";
            c.lineWidth = 4;
            c.beginPath();
            // 一个世界单位 = 200 像素，底边就是地面附近
            if (grid !== "v") for (let y = 160; y < 980; y += 200) { c.moveTo(44, y + 20); c.lineTo(1496, y + 20); }
            if (grid !== "h") for (let x = 110; x < 1500; x += 330) { c.moveTo(x, 150); c.lineTo(x, 980); }
            c.stroke();
            texture.needsUpdate = true;
        },
    };
}

/**
 * 把首页舞台接到页面上。root 里需要有 [data-stage-canvas]、按顺序排好的 section、
 * [data-stage-tip] 和 [data-stage-goal]。返回清理函数。
 * 显卡中断、某一帧出错或实在跑不动（reason 为 "slow"）时停下并调用 onCrash，由调用方决定下一步。
 */
export function mountHomeStage(root, onCrash) {
    const host = root.querySelector("[data-stage-canvas]");
    const sections = [...root.querySelectorAll("section")];
    const tip = root.querySelector("[data-stage-tip]");
    const goalText = root.querySelector("[data-stage-goal]");
    const mailLink = root.querySelector('a[href^="mailto:"]');
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const listeners = new AbortController();

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    const canvas = renderer.domElement;
    host.replaceChildren(canvas);
    renderer.shadowMap.enabled = true;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.03);
    scene.environment = environment.texture;
    const camera = new THREE.PerspectiveCamera(26, 1, 1, 260);

    const pattern = createLightPattern();
    const sun = new THREE.SpotLight("#fff1d8", 3, 0, 0.62, 0, 0);
    sun.position.set(-9.5, 10.5, 16);
    sun.target.position.set(1.2, 1.6, -2.5);
    sun.map = pattern.texture;
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { near: 6, far: 60 });
    Object.assign(sun.shadow, { radius: 2.6, bias: -0.0004, normalBias: 0.03 });
    const fill = new THREE.DirectionalLight("#fff", 0.7);
    fill.position.set(3, 15, 9);
    Object.assign(fill.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 });
    Object.assign(fill.shadow, { radius: 9, bias: -0.001, normalBias: 0.05 });
    const bulb = new THREE.PointLight("#ffd08a", 0, 16, 1.4);
    bulb.position.set(4.25, 2.35, -1);
    scene.add(sun, sun.target, fill, bulb);

    // 墙：很淡的灰泥起伏
    const waves = Array.from({ length: 14 }, () => {
        const phase = Math.random() * 6.3;
        // 波长都是 512 的整数分之一，先算好一圈再查表，手机上能省几十毫秒
        return [Math.round(Math.random() * 8 - 4), Math.round(Math.random() * 8 - 4), Float32Array.from({ length: 512 }, (_, i) => Math.sin((i / 512) * 2 * PI + phase) * 1.1)];
    });
    const plaster = noiseTexture(512, (x, y) => {
        let sum = 243 + Math.random() * 9;
        for (const [a, b, wave] of waves) sum += wave[(a * x + b * y) & 511];
        return sum;
    });
    plaster.colorSpace = THREE.SRGBColorSpace;
    plaster.anisotropy = 8;
    const wall = new THREE.MeshStandardMaterial({ color: "#fff", roughness: 0.95, map: plaster });
    const backdrop = new THREE.Mesh(createBackdropGeometry(), wall);
    backdrop.receiveShadow = true;
    scene.add(backdrop);

    // 积木：上漆木头
    const grain = noiseTexture(256, () => 118 + Math.random() * 22);
    grain.repeat.set(2, 2);
    const painted = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.52, clearcoat: 0.28, clearcoatRoughness: 0.42, bumpMap: grain, bumpScale: 0.25 });
    const part = {};
    const blocks = createBlockGeometries().map(([name, geometry, color], index) => {
        const mesh = new THREE.Mesh(geometry, painted(color));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData = { name, index, lift: 0, speed: 0 };
        scene.add(mesh);
        part[name] = mesh;
        return mesh;
    });
    part.ball.material.emissive = new THREE.Color("#ffc766");
    part.ball.material.emissiveIntensity = 0;
    const tray = createTray(painted);
    scene.add(tray);
    const chartFace = createChartFace();
    part.card.add(chartFace.mesh);

    const wallColors = WALL.map((c) => new THREE.Color(c));
    const inkColors = INK.map((c) => new THREE.Color(c));
    const lights = LIGHTS.map(([intensity, color, ambient, side]) => ({ intensity, color: new THREE.Color(color), ambient, side }));

    // ---------- 摆法 ----------
    let mobile = false;
    let poses = [];
    let chartPoses = [];
    let hops = [];
    const euler = new THREE.Euler();
    function resolvePose(definition) {
        const spread = Math.max(1, innerWidth / innerHeight / 1.6);
        return blocks.map((mesh, i) => {
            const side = i % 2 ? 1 : -1;
            const offstage = [side * ((side < 0 ? 25 : 17) + (i % 4) * 1.6) * spread, 0.9, -3 + (i % 5) * 1.3];
            const v = definition[mesh.userData.name] || offstage;
            return {
                p: new THREE.Vector3(v[0], v[1], v[2]),
                q: new THREE.Quaternion().setFromEuler(euler.set(v[3] || 0, v[4] || 0, v[5] || 0)),
                s: v[6] || 1,
            };
        });
    }
    const chart = { from: 0, to: 0, t: 1, drawn: true };
    function buildPoses() {
        poses = scenePoses(mobile).map(resolvePose);
        chartPoses = CHART_KINDS.map((_, kind) => resolvePose(chartPose(kind, mobile)));
        poses[SCENE.charts] = resolvePose(chartPose(chart.to, mobile));
        hops = heroHops(mobile);
    }
    chartFace.draw(CHART_KINDS[0]);

    // ---------- 尺寸和画质 ----------
    // 手机的地址栏会一收一放。画布按收起后的高度铺满（canvasHeight），构图按展开时的高度算（height），
    // 两个都不随地址栏变，滚动时画面就不会跳，也不用重建画布。
    let width = 1, height = 1, canvasHeight = 1, tier = 0, builtFor = "", drawnSize = "";
    const tiers = () => (mobile ? PHONE_TIERS : DESKTOP_TIERS);
    function resize() {
        width = root.clientWidth || innerWidth;
        canvasHeight = host.clientHeight || innerHeight;
        mobile = width <= MOBILE_WIDTH;
        height = mobile ? sections[0].firstElementChild.clientHeight : canvasHeight;
        const ratio = Math.min(devicePixelRatio, tiers()[tier][0]), size = `${width}x${canvasHeight}@${ratio}`;
        if (size !== drawnSize) {
            drawnSize = size;
            renderer.setPixelRatio(ratio);
            renderer.setSize(width, canvasHeight, false);
        }
        camera.aspect = width / height;
        const shape = `${mobile}:${Math.max(1, width / height / 1.6).toFixed(1)}`;
        if (shape !== builtFor) {
            builtFor = shape;
            buildPoses();
        }
    }
    function setTier(next) {
        tier = next;
        const [, shadowSize, patternSize, softShadow, fillShadow] = tiers()[tier];
        renderer.shadowMap.type = softShadow ? THREE.VSMShadowMap : THREE.PCFShadowMap;
        for (const [light, size] of [[sun, shadowSize], [fill, shadowSize / 2]]) {
            light.shadow.mapSize.set(size, size);
            light.shadow.map?.dispose();
            light.shadow.map = null;
            light.shadow.mapPass?.dispose();
            light.shadow.mapPass = null;
            light.shadow.blurSamples = tier ? 9 : 14;
        }
        fill.castShadow = fillShadow;
        pattern.setSize(patternSize);
        for (const m of blocks) Object.assign(m.material, tier === LAST_TIER ? { clearcoat: 0, bumpMap: null } : { clearcoat: 0.28, bumpMap: grain });
        scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
        root.dataset.stageTier = String(tier);
        resize();
    }
    let samples = [], sampleTime = 0, warmup = 0, slowest = 0, watching = true;
    function watchFrameRate(ms) {
        if (!watching) return;
        if (document.hidden) { samples = []; sampleTime = 0; return; }
        warmup += ms;
        if (warmup < 1200) return;
        samples.push(ms);
        sampleTime += ms;
        if (samples.length < 4 || sampleTime < 900) return;
        const median = samples.sort((a, b) => a - b)[samples.length >> 1];
        samples = [];
        sampleTime = 0;
        if (median <= 24) return;
        warmup = 0;
        slowest = Math.max(slowest, median);
        if (tier < LAST_TIER) { setTier(median > 90 ? LAST_TIER : tier + 1); return; }
        // 像素少了十几倍还没明显变快，说明是浏览器自己限了帧率（省电模式、窗口在后台），画质不背这个锅
        watching = false;
        const capped = median <= 45 && median > slowest * 0.6;
        if (capped) setTier(1);
        // 真的跑不动：电脑换成录好的动画；手机没有动画版，二十几帧以上就继续跑
        else if (median > 45 || width > MOBILE_WIDTH) throw "slow"; // render() 接住后交给 onCrash
    }
    resize();
    setTier(0);
    addEventListener("resize", resize, { signal: listeners.signal });

    // ---------- 滚动、鼠标、点击 ----------
    let current = scrollTarget(sections, height);
    const atScene = (n) => Math.abs(current - n) < 0.12;
    const near = (n, w = 0.4) => ease(1 - Math.abs(current - n) / w);
    const mouse = new THREE.Vector2(), pointer = new THREE.Vector2(), ray = new THREE.Raycaster();
    const toPointer = (e) => pointer.set((e.clientX / width) * 2 - 1, 1 - (e.clientY / canvasHeight) * 2);
    const pick = (from) => { ray.setFromCamera(from, camera); return ray.intersectObjects(blocks, false)[0]?.object || null; };
    const shot = { state: "idle", t: 0, x: 0, y: 0, keeper: 0, dive: 0, saved: false, taken: 0, scored: 0, cheer: 9, ball: new THREE.Vector3() };
    const goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 1.5), hit = new THREE.Vector3();

    addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") mouse.copy(toPointer(e)); }, { signal: listeners.signal, passive: true });
    canvas.addEventListener("click", (e) => {
        toPointer(e);
        const block = pick(pointer);
        if (atScene(SCENE.goal)) {
            if (shot.state !== "idle" || !ray.ray.intersectPlane(goalPlane, hit)) return;
            shot.x = clamp(hit.x, -3.1, 3.1);
            shot.y = clamp(hit.y, 0.42, 3.6);
            shot.dive = clamp(Math.random() < 0.62 ? shot.x * (0.75 + Math.random() * 0.4) : -shot.x * 0.7 + Math.random() - 0.5, -1.75, 1.75);
            shot.state = "fly";
            shot.t = 0;
            shot.taken++;
            return;
        }
        if (atScene(SCENE.charts)) {
            if (!block || chart.t < 1) return;
            chart.from = chart.to;
            chart.to = (chart.to + 1) % CHART_KINDS.length;
            chart.t = 0;
            chart.drawn = false;
            return;
        }
        if (!block) return;
        block.userData.speed = 2.6;
        if (atScene(SCENE.contact) && ENVELOPE.includes(block.userData.name) && mailLink) location.href = mailLink.href;
    }, { signal: listeners.signal });

    // ---------- 每帧 ----------
    const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), axis = new THREE.Vector3(), spin = new THREE.Quaternion(), lean = new THREE.Quaternion(), color = new THREE.Color();
    function placeBlock(mesh, i, f) {
        const n = mesh.userData.index, a = poses[i][n], b = poses[i + 1][n];
        const t = ease((f - (((n * 7) % 17) / 17) * 0.32) / 0.68), arc = Math.sin(PI * t);
        mesh.position.lerpVectors(a.p, b.p, t);
        mesh.position.y += arc * Math.min(2.4, 0.5 + a.p.distanceTo(b.p) * 0.3);
        mesh.position.z += arc * ((n % 5) - 1.2) * 0.5;
        mesh.quaternion.slerpQuaternions(a.q, b.q, t);
        if (t > 0 && t < 1) {
            axis.set(Math.sin(n * 2.1), Math.cos(n * 1.3), Math.sin(n * 0.7)).normalize();
            mesh.quaternion.premultiply(spin.setFromAxisAngle(axis, arc * 0.8));
        }
        mesh.scale.setScalar(lerp(a.s, b.s, t));
    }
    function advanceChart(dt) {
        if (chart.t >= 1) return;
        chart.t = still ? 1 : Math.min(1, chart.t + dt / 0.95);
        if (!chart.drawn && chart.t > 0.4) { chart.drawn = true; chartFace.draw(CHART_KINDS[chart.to]); }
        poses[SCENE.charts].forEach((live, n) => {
            const a = chartPoses[chart.from][n], b = chartPoses[chart.to][n];
            const t = ease((chart.t - (n % 6) * 0.045) / 0.77), arc = Math.sin(PI * t), moved = a.p.distanceTo(b.p) > 0.01;
            live.p.lerpVectors(a.p, b.p, t);
            if (moved) { live.p.y += arc * 0.5; live.p.z += arc * 1.3; }
            live.q.slerpQuaternions(a.q, b.q, t);
            live.s = lerp(a.s, b.s, t);
        });
    }
    function updateShot(dt, weight, time) {
        shot.cheer += dt;
        if (shot.state !== "idle") {
            shot.t += dt;
            if (shot.state === "fly") {
                const u = Math.min(1, shot.t / 0.52);
                shot.ball.set(shot.x * u, 0.42 + (shot.y - 0.42) * u + Math.sin(PI * u) * 0.35, 3.4 - 4.5 * u);
                if (u >= 1) {
                    const onTarget = Math.abs(shot.x) < 2.42 && shot.y < 2.92;
                    shot.saved = onTarget && Math.abs(shot.keeper - shot.x) < 1.12 && shot.y < 2.75;
                    if (onTarget && !shot.saved) { shot.scored++; shot.cheer = 0; }
                    if (goalText) goalText.textContent = shot.saved ? "扑出去了" : onTarget ? "进了" : "偏了";
                    shot.state = "after";
                    shot.t = 0;
                }
            } else {
                const u = shot.t;
                if (shot.saved) shot.ball.set(shot.x + (shot.x - shot.keeper + 0.3) * 2.2 * u, Math.max(0.42, shot.y + 1.6 * u - 5 * u * u), -1.1 + 3.2 * u);
                else shot.ball.set(shot.x, Math.max(0.42, shot.y - 5 * u * u), Math.max(-2.6, -1.1 - 6 * u));
                if (u > 1.35) {
                    shot.state = "idle";
                    shot.dive = 0;
                    if (goalText) goalText.textContent = `踢了 ${shot.taken} 脚，进 ${shot.scored} 个`;
                }
            }
            if (weight > 0.2) part.ball.position.copy(shot.ball);
        }
        const idle = shot.state === "idle", goTo = idle ? mouse.x * 0.9 + Math.sin(time * 1.6) * 0.12 : shot.dive;
        shot.keeper += (goTo - shot.keeper) * (1 - Math.exp(-dt * (idle ? 5 : 9)));
        if (!weight) return;
        lean.setFromAxisAngle(Z_AXIS, (idle ? -shot.keeper * 0.06 : -shot.keeper * 0.42) * weight);
        const jump = idle ? Math.abs(Math.sin(time * 3.2)) * 0.07 : Math.sin(Math.min(1, shot.t * 1.8) * PI) * 0.25;
        for (const name of KEEPER) {
            const m = part[name];
            v1.set(m.position.x, m.position.y, 0).applyQuaternion(lean);
            m.position.x = v1.x + shot.keeper * weight;
            m.position.y = v1.y + jump * weight;
            m.quaternion.premultiply(lean);
        }
        LETTERS.forEach((name, i) => {
            const u = shot.cheer - i * 0.07;
            if (u > 0 && u < 1.4) part[name].position.y += Math.abs(Math.sin((u / 1.4) * PI * 3)) * 0.7 * (1 - u / 1.4) * weight;
        });
    }
    function updateTip(weight, hovered, time) {
        if (weight <= 0.8) { tip.style.opacity = "0"; return; }
        const name = hovered && BRIDGE_LABELS[hovered.userData.name] ? hovered.userData.name : BRIDGE_ORDER[Math.floor((time * 0.95) % BRIDGE_ORDER.length)];
        const total = name === "A" || name === "B";
        if (tip.dataset.name !== name) {
            tip.dataset.name = name;
            const value = document.createElement("b");
            value.textContent = BRIDGE_LABELS[name][1];
            tip.replaceChildren(BRIDGE_LABELS[name][0], value);
            tip.style.color = total && !mobile ? "#fff" : "#1b1a17";
        }
        // 手机上柱子比字窄，总数写到柱子脚下
        const inside = total && !mobile;
        const m = part[name], drop = inside ? 0 : { A: 1.3, B: 1.7, d1: 0.45, d2: 0.25, d3: 0.55, d4: 0.35 }[name] + 0.18;
        v1.set(m.position.x, m.position.y - drop, m.position.z + 0.55).project(camera);
        v2.set(m.position.x + 1, m.position.y - drop, m.position.z + 0.55).project(camera);
        const angle = Math.atan2((v1.y - v2.y) * canvasHeight, (v2.x - v1.x) * width);
        tip.style.transform = `translate(${((v1.x + 1) / 2) * width}px, ${((1 - v1.y) / 2) * canvasHeight}px) translate(-50%, ${inside ? "-50%" : "0"}) rotate(${angle}rad)`;
        tip.style.opacity = "1";
    }

    let last = 0, frame = 0, clock = -REVEAL, hopStart;
    const themeColor = document.querySelector('meta[name="theme-color"]'), siteTheme = themeColor?.content;
    let themed = -1;
    function crash(reason) {
        cancelAnimationFrame(frame);
        onCrash?.(reason);
    }
    canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); crash("graphics context lost"); }, { signal: listeners.signal });
    function render(now) {
        frame = requestAnimationFrame(render);
        try {
            drawFrame(now);
        } catch (error) {
            crash(error);
        }
    }
    function drawFrame(now) {
        const ms = last ? now - last : 16, dt = Math.min(0.05, ms / 1000);
        if (last && !still) clock += dt;
        const time = Math.max(0, clock);
        // 手机上 3D 出来之前，小球已经用 CSS 在静态画面上跳了，从它现在的位置接着跳
        if (hopStart === undefined) {
            const hopping = still ? undefined : root.querySelector("[data-stage-ball]")?.getAnimations?.().find((animation) => animation.animationName === "hero-ball");
            hopStart = hopping ? Number(hopping.currentTime) / 1000 : null;
        }
        const hopTime = hopStart === null ? time : hopStart + clock + REVEAL;
        last = now;
        watchFrameRate(ms);

        // stageAt 只给 scripts/capture-home-film.mjs 用：录动画时逐帧指定位置
        const goTo = root.stageAt ?? scrollTarget(sections, height);
        current = root.stageAt !== undefined ? goTo : still ? Math.round(goTo) : current + (goTo - current) * (1 - Math.exp(-dt * 7));
        if (Math.abs(goTo - current) < 0.0004) current = goTo;
        const i = Math.min(Math.floor(current), WALL.length - 2), j = i + 1, f = wallProgress(current - i);

        // 墙的颜色和光
        wall.color.copy(wallColors[i]).lerp(wallColors[j], f);
        root.style.setProperty("--stage-bg", `#${wall.color.getHexString()}`);
        // 手机浏览器的状态栏跟着墙面换色
        if (themeColor && themed !== Math.round(current)) {
            themed = Math.round(current);
            themeColor.content = WALL[themed];
        }
        color.copy(inkColors[i]).lerp(inkColors[j], ease((f - 0.3) / 0.4));
        root.style.setProperty("--stage-ink", `#${color.getHexString()}`);
        const { uT, uW, uWind } = pattern.uniforms;
        uW.value.forEach((_, n) => { uW.value[n] = n === i ? 1 - f : n === j ? f : 0; });
        uT.value = time;
        uWind.value += (mouse.x - uWind.value) * (1 - Math.exp(-dt * 3));
        sun.intensity = lerp(lights[i].intensity, lights[j].intensity, f);
        sun.color.copy(lights[i].color).lerp(lights[j].color, f);
        scene.environmentIntensity = lerp(lights[i].ambient, lights[j].ambient, f);
        fill.intensity = lerp(lights[i].side, lights[j].side, f);

        part.ball.visible = !root.stageHideBall; // 只给截图脚本用
        advanceChart(dt);
        for (const m of blocks) placeBlock(m, i, current - i);

        // 开场：球踩过字母，被踩的字母往下一沉
        const hero = near(SCENE.hero);
        if (hero > 0) {
            part.ball.position.lerp(v1.set(...hopAlong(hops, hopTime, HERO_HOP), 0), hero);
            if (!mobile) LETTERS.forEach((name, n) => {
                const phase = (time * HERO_HOP.speed - n + 5) % 5;
                if (phase < 0.35) part[name].position.y -= Math.sin((phase / 0.35) * PI) * 0.04 * hero;
            });
        }
        // 车：颠簸，跟着鼠标前后开
        const car = near(SCENE.car, 0.35);
        if (car > 0) {
            CAR_BODY.forEach((name, n) => { part[name].position.y += Math.sin(time * 9) * 0.018 * car * (1 + n * 0.35); });
            part.d4.position.y += Math.abs(Math.sin(time * 4.5)) * 0.05 * car;
            for (const name of CAR_PARTS) part[name].position.x += mouse.x * 0.35 * car;
        }
        const bridge = near(SCENE.bridge, 0.35);
        if (bridge > 0) part.ball.position.lerp(v1.set(...hopAlong(BRIDGE_HOPS, time, { speed: 0.95, high: 0.75, back: 1.6 }), 0), bridge);
        const board = near(SCENE.charts, 0.5);
        chartFace.mesh.visible = board > 0.01;
        chartFace.mesh.material.opacity = board;
        updateShot(dt, near(SCENE.goal, 0.3), time);
        const lamp = near(SCENE.contact);
        part.ball.material.emissiveIntensity = lamp * 2.2;
        bulb.intensity = 85 * lamp;
        const rise = ease((current - 5.35) / 0.6);
        tray.position.y = -1.1 + 1.1 * rise;
        tray.visible = rise > 0.001;

        // 指到就轻轻抬起
        const at = Math.round(current), resting = Math.abs(current - at) < 0.12;
        const hovered = resting && !mobile ? pick(mouse) : null;
        const onMail = at === SCENE.contact && hovered && ENVELOPE.includes(hovered.userData.name);
        canvas.style.cursor = onMail || (resting && (at === SCENE.goal || (at === SCENE.charts && hovered))) ? "pointer" : "";
        for (const m of blocks) {
            const u = m.userData, lifted = at !== SCENE.goal && at !== SCENE.charts && (onMail ? ENVELOPE.includes(u.name) : m === hovered);
            u.speed += (((lifted ? 0.16 : 0) - u.lift) * 95 - u.speed * 13) * dt;
            u.lift += u.speed * dt;
            m.position.y += Math.max(-0.02, u.lift);
        }

        // 镜头
        const view = (n) => lerp(CAMERAS[i][n], CAMERAS[j][n], f);
        const azimuth = ((view(0) + mouse.x * 3) * PI) / 180, elevation = ((view(1) - mouse.y * 1.5) * PI) / 180;
        const distance = mobile ? lerp(MOBILE_DISTANCE[i], MOBILE_DISTANCE[j], f) : view(2) * Math.max(1, 1.62 / camera.aspect);
        v1.set(view(3), view(4), view(5));
        camera.position.set(v1.x + Math.sin(azimuth) * Math.cos(elevation) * distance, v1.y + Math.sin(elevation) * distance, v1.z + Math.cos(azimuth) * Math.cos(elevation) * distance);
        camera.lookAt(v1);
        const shiftY = mobile ? MOBILE_SHIFT_Y : SHIFT_Y;
        camera.setViewOffset(width, height, mobile ? 0 : -width * lerp(SHIFT_X[i], SHIFT_X[j], f), height * lerp(shiftY[i], shiftY[j], f), width, canvasHeight);
        camera.updateMatrixWorld();

        fadeSections(sections, current);
        updateTip(bridge, hovered, time);

        renderer.toneMapping = THREE.NoToneMapping;
        pattern.render(renderer);
        renderer.toneMapping = THREE.NeutralToneMapping;
        renderer.render(scene, camera);
        if (root.dataset.stage !== "on") root.dataset.stage = "on";
    }
    // 着色器先在后台编译好再开始画，编译期间页面照样能滚动
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.compileAsync(scene, camera).catch(() => {}).then(() => {
        if (!listeners.signal.aborted) frame = requestAnimationFrame(render);
    });

    return () => {
        cancelAnimationFrame(frame);
        listeners.abort();
        tip.style.opacity = "0";
        if (themeColor) themeColor.content = siteTheme;
        scene.traverse((o) => {
            o.geometry?.dispose();
            if (!o.material) return;
            o.material.map?.dispose();
            o.material.dispose();
        });
        grain.dispose();
        pattern.dispose();
        environment.dispose();
        pmrem.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
        resetStage(root, sections);
    };
}
