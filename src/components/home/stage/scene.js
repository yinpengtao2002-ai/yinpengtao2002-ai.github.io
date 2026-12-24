import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { COLORS, createBackdropGeometry, createBlockGeometries, createTray } from "./blocks.js";
import { createCaliperGeometry, createCarDetails, createRimGeometry } from "./car.js";
import { createWorlds } from "./worlds.js";
import { createDrive, createWheelBlur } from "./drive.js";
import { createFloor } from "./floor.js";
import { createLightPattern } from "./light.js";
import { blendHop, flyBlock, HOP_FADE, parkSpread, resolvePose, trayX } from "./motion.js";
import {
    BRIDGE_HOPS, BRIDGE_LABELS, CAMERAS, CHART_KINDS, chartPose, DRIVE, FLOORS, heroHops, INK, LETTERS, LIGHTS, MOBILE_DISTANCE, MOBILE_SHIFT_Y, SCENE, scenePoses, SHIFT_X, SHIFT_Y, SKIES, WALL,
} from "./poses.js";
import ROUTES from "./routes.json" with { type: "json" };
import { clamp, ease, fadeSections, lerp, MOBILE_WIDTH, resetStage, scrollTarget, wallProgress } from "./shared.js";

const PI = Math.PI;
const CAR_BODY = ["slab", "nose", "tail", "roof"];
const WHEELS = ["w1", "w2", "w3", "w4"];
const CAR_PARTS = [...CAR_BODY, ...WHEELS];
const KEEPER = ["d4", "d3", "w1", "d2", "d1"];
const ENVELOPE = ["card", "flap", "seal"];
const BRIDGE_ORDER = ["A", "d1", "d2", "d3", "d4", "B"];
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/**
 * 四档画质：[最高像素比, 主灯阴影图, 光斑图, 软阴影, 补光也投影子, 倒影大小, 倒影取样数]。
 * 跑不动就往下换；最后一档还慢就交给录好的动画（film.js）。
 * 手机屏幕小，阴影图减半看不出差别，像素比则要保住，不然一眼就糊。
 */
const DESKTOP_TIERS = [[2, 2048, 1024, true, true, 0.5, 12], [1.25, 1024, 768, true, true, 0.5, 8], [1, 1024, 512, false, false, 0.35, 5], [0.55, 512, 256, false, false, 0, 1]];
const PHONE_TIERS = [[2, 1024, 768, true, true, 0.45, 9], [1.6, 1024, 512, true, false, 0.4, 5], [1.25, 512, 512, false, false, 0, 1], [1, 512, 256, false, false, 0, 1]];
/** 大屏最多画这么多像素（约等于 14 寸笔记本的高清屏），再多看不出差别，显卡却要多花一半力气。 */
const MOST_PIXELS = 4.6e6;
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
    const wall = new THREE.MeshStandardMaterial({ color: "#fff", roughness: 0.95, map: plaster, dithering: true });
    const floor = createFloor(wall);
    const backdrop = new THREE.Mesh(createBackdropGeometry(), wall);
    backdrop.receiveShadow = true;
    scene.add(backdrop);

    // 积木：上了一层亮漆的木头
    const grain = noiseTexture(256, () => 118 + Math.random() * 22);
    grain.repeat.set(2, 2);
    const painted = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.16, bumpMap: grain, bumpScale: 0.2 });
    const part = {};
    const blocks = createBlockGeometries().map(([name, geometry, color], index) => {
        const mesh = new THREE.Mesh(geometry, painted(color));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData = { name, index, lift: 0, raised: 0, speed: 0 };
        scene.add(mesh);
        part[name] = mesh;
        return mesh;
    });
    part.ball.material.emissive = new THREE.Color("#ffc766");
    part.ball.material.emissiveIntensity = 0;
    // 车窗、车灯这些细节跟着各自那块积木走；轮毂只在拼成车时才长出来，平时轮子还是一块黑积木
    const trim = (color, roughness, glow = 0) => new THREE.MeshStandardMaterial({ color, roughness, emissive: color, emissiveIntensity: glow });
    const trims = { dark: trim("#0c0e10", 0.6), glass: trim("#1a2128", 0.1), chrome: trim("#9aa2a9", 0.25), light: trim("#ffffff", 0.3, 0.9), red: trim("#e8281c", 0.35, 0.7), paint: part.slab.material };
    for (const [name, details] of Object.entries(createCarDetails())) for (const [kind, geometry] of Object.entries(details)) {
        const mesh = new THREE.Mesh(geometry, trims[kind]);
        mesh.receiveShadow = true;
        mesh.castShadow = kind === "paint";
        part[name].add(mesh);
    }
    const rimGeometry = createRimGeometry(0.55, 0.36), caliperGeometry = createCaliperGeometry(0.55, 0.36);
    const rimMaterial = new THREE.MeshStandardMaterial({ color: "#41464c", roughness: 0.3, metalness: 0.4 }), caliperMaterial = trim(COLORS.yellow, 0.5);
    const rims = WHEELS.map((name) => {
        const rim = new THREE.Mesh(rimGeometry, rimMaterial), caliper = new THREE.Mesh(caliperGeometry, caliperMaterial);
        if (name === "w2" || name === "w4") caliper.rotation.y = PI; // 前轮的卡钳在轴后面，后轮的在轴前面
        part[name].add(rim, caliper);
        return { rim, caliper };
    });
    const blurs = WHEELS.map((name) => {
        const blur = createWheelBlur(0.55 * 0.8, 0.205);
        part[name].add(blur);
        return blur;
    });
    const drive = createDrive();
    const worlds = createWorlds();
    scene.add(drive.group, worlds.group);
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
    let hops;
    let routes = {}, above = [];
    const sizes = blocks.map((mesh) => { mesh.geometry.computeBoundingBox(); return [mesh.userData.name, -mesh.geometry.boundingBox.min.y]; });
    const chart = { from: 0, to: 0, t: 1, drawn: true, idle: 0 };
    function buildPoses() {
        const spread = parkSpread(mobile, width / height), resolve = (definition) => resolvePose(definition, sizes, spread);
        poses = scenePoses(mobile).map(resolve);
        chartPoses = CHART_KINDS.map((_, kind) => resolve(chartPose(kind, mobile)));
        poses[SCENE.charts] = resolve(chartPose(chart.to, mobile));
        routes = ROUTES[mobile ? "phone" : "desktop"];
        above = routes.above;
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
        const ratio = Math.min(devicePixelRatio, tiers()[tier][0], Math.max(1, Math.sqrt(MOST_PIXELS / (width * canvasHeight)))), size = `${width}x${canvasHeight}@${ratio}`;
        if (size !== drawnSize) {
            drawnSize = size;
            renderer.setPixelRatio(ratio);
            renderer.setSize(width, canvasHeight, false);
        }
        camera.aspect = width / height;
        const shape = `${mobile}:${Math.max(1, width / height / 2.4).toFixed(1)}`;
        if (shape !== builtFor) {
            builtFor = shape;
            buildPoses();
        }
    }
    function setTier(next) {
        tier = next;
        const [, shadowSize, patternSize, softShadow, fillShadow, mirrorScale, mirrorTaps] = tiers()[tier];
        floor.setQuality(mirrorScale, mirrorTaps);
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
        for (const m of blocks) Object.assign(m.material, tier === LAST_TIER ? { clearcoat: 0, bumpMap: null } : { clearcoat: 0.7, bumpMap: grain });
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
    const atTrain = (from) => {
        if (still || !(atScene(SCENE.hero) || atScene(SCENE.more))) return false;
        ray.setFromCamera(from, camera);
        const train = ray.intersectObjects(worlds.railway.cars, false)[0], block = ray.intersectObjects(blocks, false)[0];
        return Boolean(train) && !(block?.distance < train.distance); // 开到积木后面就点不着
    };
    const shot = { state: "idle", t: 0, x: 0, y: 0, keeper: 0, tilt: 0.06, dive: 0, saved: false, passed: false, taken: 0, scored: 0, cheer: 9, ball: new THREE.Vector3() };
    // run 开了多远，t 开了多久，boost 是油门踩下去之后还剩多少劲，push 是因此往前冲了多少
    const driving = { run: 0, t: 0, boost: 0, push: 0, spin: 0 }, pivot = new THREE.Vector3(0, 0.45, 0);
    const goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 1.6), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();

    addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") mouse.copy(toPointer(e)); }, { signal: listeners.signal, passive: true });
    canvas.addEventListener("click", (e) => {
        toPointer(e);
        const block = pick(pointer);
        if (atTrain(pointer)) { worlds.railway.toot(); return; }
        if (atScene(SCENE.goal)) {
            if (shot.state !== "idle" || !ray.ray.intersectPlane(goalPlane, hit)) return;
            // 球不会从门柱和横梁中间穿过去：擦边的算到里侧或外侧
            const wide = Math.abs(hit.x);
            shot.x = Math.sign(hit.x) * (wide < 1.96 ? wide : wide < 2.5 ? 1.96 : clamp(wide, 3.04, 3.3));
            shot.y = hit.y < 2.55 ? Math.max(0.42, hit.y) : wide < 2.5 && hit.y < 3.1 ? 2.55 : clamp(hit.y, 3.64, 3.9);
            shot.dive = clamp(Math.random() < 0.55 ? shot.x * (0.75 + Math.random() * 0.4) : -shot.x * 0.7 + Math.random() - 0.5, -1.75, 1.75);
            shot.state = "fly";
            shot.passed = false;
            shot.t = 0;
            shot.taken++;
            return;
        }
        if (atScene(SCENE.charts)) {
            if (!block || chart.t < 1) return;
            nextChart();
            return;
        }
        if (atScene(SCENE.car)) {
            // 踩一脚油门
            if (!still && CAR_PARTS.includes(block?.userData.name)) driving.boost = 1;
            return;
        }
        if (!block) {
            // 点水面起一圈波纹
            if (FLOORS[Math.round(current)].water && ray.ray.intersectPlane(ground, hit)) floor.ripple(hit.x, hit.z, 1.3);
            return;
        }
        block.userData.speed = 2.6;
        if (atScene(SCENE.contact) && ENVELOPE.includes(block.userData.name) && mailLink) location.href = mailLink.href;
    }, { signal: listeners.signal });

    // ---------- 每帧 ----------
    const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), lean = new THREE.Quaternion(), color = new THREE.Color();
    function nextChart() {
        chart.from = chart.to;
        chart.to = (chart.to + 1) % CHART_KINDS.length;
        chart.t = 0;
        chart.drawn = false;
        chart.idle = 0;
    }
    function advanceChart(dt) {
        if (chart.t >= 1) {
            // 没人点也自己换着看
            chart.idle = atScene(SCENE.charts) && !still ? chart.idle + dt : 0;
            if (chart.idle < 2.6) return;
            nextChart();
        }
        chart.t = still ? 1 : Math.min(1, chart.t + dt / 1.15);
        if (!chart.drawn && chart.t > 0.4) { chart.drawn = true; chartFace.draw(CHART_KINDS[chart.to]); }
        const route = routes[`c${chart.from}`];
        poses[SCENE.charts].forEach((live, n) => flyBlock(
            { position: live.p, quaternion: live.q, scale: { setScalar: (value) => { live.s = value; } } },
            n, chartPoses[chart.from][n], chartPoses[chart.to][n], chart.t, route[n],
        ));
    }
    /** 球（在世界里的 x、y）有没有碰到守门员：换算到他自己的倾斜角度里，再和身体、头、两条胳膊比。 */
    function touchesKeeper(x, y) {
        const angle = shot.keeper * shot.tilt, dx = x - shot.keeper, dy = y - Math.abs(Math.sin(angle)) * 0.62, r = 0.42;
        const u = dx * Math.cos(angle) - dy * Math.sin(angle), v = dx * Math.sin(angle) + dy * Math.cos(angle);
        return (Math.abs(u) < 0.5 + r && v < 1.8 + r) || Math.hypot(u, v - 2.35) < 0.55 + r || (Math.abs(Math.abs(u) - 1.1) < 0.62 + r && Math.abs(v - 1.62) < 0.56 + r);
    }
    function updateShot(dt, weight, time) {
        shot.cheer += dt;
        if (shot.state !== "idle") {
            shot.t += dt;
            if (shot.state === "fly") {
                const u = Math.min(1, shot.t / 0.52);
                shot.ball.set(shot.x * u, 0.42 + (shot.y - 0.42) * u + Math.sin(PI * u) * 0.35, 3.4 - 5 * u);
                // 球到守门员跟前（z 0.15）时判断有没有碰到他
                if (!shot.passed && shot.ball.z <= 0.15) {
                    shot.passed = true;
                    shot.saved = touchesKeeper(shot.ball.x, shot.ball.y);
                }
                if (shot.saved || u >= 1) {
                    const scored = !shot.saved && Math.abs(shot.x) < 2 && shot.y < 2.6;
                    if (scored) { shot.scored++; shot.cheer = 0; }
                    if (goalText) goalText.textContent = shot.saved ? "扑出去了" : scored ? "进了" : "偏了";
                    if (shot.saved) { shot.x = shot.ball.x; shot.y = shot.ball.y; }
                    shot.state = "after";
                    shot.t = 0;
                }
            } else {
                const u = shot.t;
                if (shot.saved) shot.ball.set(shot.x + (shot.x - shot.keeper + 0.3) * 2.2 * u, Math.max(0.42, shot.y + 1.6 * u - 5 * u * u), 0.15 + 3.2 * u);
                else shot.ball.set(shot.x, Math.max(0.42, shot.y - 5 * u * u), Math.max(Math.abs(shot.x) < 2 && shot.y < 2.6 ? -2.4 : -3, -1.6 - 6 * u)); // 进了就被网兜住
                if (u > 1.35) {
                    shot.state = "idle";
                    shot.saved = false;
                    shot.dive = 0;
                    if (goalText) goalText.textContent = `踢了 ${shot.taken} 脚，进 ${shot.scored} 个`;
                }
            }
            part.ball.position.lerp(shot.ball, Math.min(1, weight * 2));
        }
        const idle = shot.state === "idle", goTo = idle ? mouse.x * 0.9 + Math.sin(time * 1.6) * 0.12 : shot.state === "fly" && shot.passed ? shot.keeper : shot.dive;
        shot.keeper += (goTo - shot.keeper) * (1 - Math.exp(-dt * (idle ? 5 : 9)));
        shot.tilt += ((idle ? 0.06 : 0.42) - shot.tilt) * (1 - Math.exp(-dt * 14));
        if (!weight) return;
        const angle = shot.keeper * shot.tilt * weight;
        lean.setFromAxisAngle(Z_AXIS, -angle);
        const jump = idle ? Math.abs(Math.sin(time * 3.2)) * 0.07 : Math.abs(Math.sin(time * 3.2)) * 0.07;
        for (const name of KEEPER) {
            const m = part[name];
            v1.set(m.position.x, m.position.y, 0).applyQuaternion(lean);
            m.position.x = v1.x + shot.keeper * weight;
            m.position.y = v1.y + jump * weight + Math.abs(Math.sin(angle)) * 0.62; // 倾斜时抬一点，不然脚和手会插进地里
            m.quaternion.premultiply(lean);
        }
        LETTERS.forEach((name, i) => {
            const u = shot.cheer - i * 0.07;
            if (u > 0 && u < 1.4) part[name].position.y += Math.abs(Math.sin((u / 1.4) * PI * 3)) * 0.7 * (1 - u / 1.4) * weight;
        });
    }
    /** 车在路上开：风景往后退，车身前后窜，加速时抬头、收油时点头。返回轮子的虚影有多浓（0 到 1）。 */
    function updateDrive(dt) {
        const on = near(SCENE.car, 0.2), moving = near(SCENE.car, 0.6);
        driving.boost *= Math.exp(-dt * 1.5);
        driving.push += (Math.min(1, driving.boost * 1.6) - driving.push) * (1 - Math.exp(-dt * 4));
        if (!still) {
            driving.t += dt;
            driving.run += dt * DRIVE.speed * moving * (1 + driving.push * 0.9);
            // 真按车速转，屏幕上看着会乱跳，所以转得慢一点，再叠一层虚影
            driving.spin += dt * moving * ((22 * PI) / 5);
        }
        drive.update(driving.run, near(SCENE.car, DRIVE.rise), near(SCENE.car, 0.1) * (0.7 + driving.push));
        if (!on) return 0;
        const beat = (driving.t / DRIVE.sway) * 2 * PI, surge = Math.sin(beat) * 0.5 + Math.sin(beat * 2) * 0.12, pull = -(Math.sin(beat) + Math.sin(beat * 2) * 0.96) / 1.6;
        const x = (mobile ? 0.6 : 1) * (surge + driving.push * 1.1 + mouse.x * 0.35) * on, z = still ? 0 : Math.sin(beat) * Math.cos(beat) * 0.1 * on;
        lean.setFromAxisAngle(Z_AXIS, (pull * 0.024 + driving.boost * 0.02) * on);
        const bounce = still ? 0 : (Math.sin(beat * 9) * 0.007 + Math.sin(beat * 14) * 0.004) * on;
        for (const name of CAR_BODY) {
            const m = part[name];
            m.position.sub(pivot).applyQuaternion(lean).add(pivot);
            m.position.y += bounce;
            m.quaternion.premultiply(lean);
        }
        for (const name of CAR_PARTS) {
            part[name].position.x += x;
            part[name].position.z += z;
        }
        return on;
    }
    /** 远景从第 i 屏变到第 j 屏，走到 f。镜头斜着看墙，太阳要横向拉宽才圆。 */
    function skyBetween(i, j, f) {
        const from = SKIES[i], to = SKIES[j], mix = (a, b) => a.map((value, n) => lerp(value, b[n], f));
        const sun = mix(mobile ? from.phone : from.sun, mobile ? to.phone : to.sun);
        return {
            sun: [...sun, Math.cos((lerp(CAMERAS[i][0], CAMERAS[j][0], f) * PI) / 180)],
            light: mix(from.light, to.light), far: mix(from.far, to.far), near: mix(from.near, to.near), paint: mix(from.paint, to.paint),
        };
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

    let last = 0, frame = 0, clock = -REVEAL, hopStart, nextRipple = 0, rippleCount = 0;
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
        // stageRestart 也只给录动画用：时钟拨回 0，小球从静态画面里的位置起跳
        if (root.stageRestart) { root.stageRestart = false; clock = -1 / 60; last = 0; Object.assign(driving, { run: 0, t: 0 }); }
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
        const { uT, uW, uWind, uDrive } = pattern.uniforms;
        uW.value.forEach((_, n) => { uW.value[n] = n === i ? 1 - f : n === j ? f : 0; });
        uT.value = time;
        uDrive.value = (driving.run / DRIVE.belt) % 1;
        uWind.value += (mouse.x - uWind.value) * (1 - Math.exp(-dt * 3));
        sun.intensity = lerp(lights[i].intensity, lights[j].intensity, f);
        sun.color.copy(lights[i].color).lerp(lights[j].color, f);
        scene.environmentIntensity = lerp(lights[i].ambient, lights[j].ambient, f);
        fill.intensity = lerp(lights[i].side, lights[j].side, f);

        part.ball.visible = !root.stageHideBall; // 只给截图脚本用
        advanceChart(dt);
        const progress = current - i, route = routes[i === SCENE.charts || j === SCENE.charts ? `${i}.${chart.to}` : `${i}`];
        blocks.forEach((m, n) => flyBlock(m, n, poses[i][n], poses[j][n], progress, route[n]));

        // 开场：球踩过字母，被踩的字母压扁一点
        const hero = Math.max(0, 1 - current / HOP_FADE), fromBridge = Math.abs(current - SCENE.bridge);
        let hop = null;
        if (hero > 0) {
            hop = hops.at(hopTime);
            const letter = part[hop.from], half = sizes[letter.userData.index][1], press = hop.press * hero;
            letter.scale.y = 1 - press / (2 * half);
            letter.position.y -= press / 2;
        }
        const rushing = updateDrive(dt);
        const wheeled = Math.max(near(SCENE.car, 0.4), near(SCENE.more, 0.4));
        for (const { rim, caliper } of rims) {
            rim.visible = caliper.visible = wheeled > 0.01;
            rim.scale.set(wheeled, 1, wheeled);
            caliper.scale.copy(rim.scale);
            rim.rotation.y = -driving.spin;
        }
        for (const blur of blurs) {
            blur.visible = rushing > 0.01;
            blur.material.opacity = rushing * 0.62;
        }
        const bridge = near(SCENE.bridge, 0.35);
        if (fromBridge < HOP_FADE) hop = BRIDGE_HOPS.at(time);
        if (hop) {
            const away = hero > 0 ? current : fromBridge, squash = lerp(hop.squash, 1, away / HOP_FADE);
            blendHop(part.ball.position, hop, away);
            part.ball.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
        }
        const board = near(SCENE.charts, 0.5);
        chartFace.mesh.visible = board > 0.01;
        chartFace.mesh.material.opacity = board;
        updateShot(dt, near(SCENE.goal, 0.3), time);
        worlds.update({ current, time, dt, mobile, cheer: shot.cheer });
        const lamp = near(SCENE.contact);
        part.ball.material.emissiveIntensity = lamp * 2.2;
        bulb.intensity = 85 * lamp;
        tray.position.x = trayX(current - SCENE.contact);
        tray.visible = current > SCENE.contact;

        // 指到就轻轻抬起
        const at = Math.round(current), resting = Math.abs(current - at) < 0.12;
        const hovered = resting && !mobile ? pick(mouse) : null;
        const onTrain = !mobile && atTrain(mouse);
        const onMail = at === SCENE.contact && hovered && ENVELOPE.includes(hovered.userData.name);
        canvas.style.cursor = onMail || (resting && (at === SCENE.goal || onTrain || (at === SCENE.charts && hovered) || (at === SCENE.car && CAR_PARTS.includes(hovered?.userData.name)))) ? "pointer" : "";
        for (const m of blocks) {
            const u = m.userData, lifted = at !== SCENE.car && at !== SCENE.goal && at !== SCENE.charts && (onMail ? ENVELOPE.includes(u.name) : m === hovered && !(hop && m === part.ball));
            u.speed += (((lifted ? 0.16 : 0) - u.lift) * 95 - u.speed * 13) * dt;
            u.lift += u.speed * dt;
            u.raised = Math.max(0, u.lift);
        }
        // 上面压着别的积木时一起抬，不会顶进去
        if (resting) for (const [lower, upper] of above[at]) blocks[upper].userData.raised = Math.max(blocks[upper].userData.raised, blocks[lower].userData.raised);
        // 脚下的积木被抬起来时，小球跟着高一点，不会陷进去
        if (hop) part.ball.userData.raised = lerp(part[hop.from].userData.raised, part[hop.to].userData.raised, hop.along);
        for (const m of blocks) m.position.y += m.userData.raised;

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

        // 地面：倒影和水
        const ground1 = FLOORS[i], ground2 = FLOORS[j], blend = (key) => lerp(ground1[key], ground2[key], f);
        floor.update({ gloss: blend("gloss"), blur: blend("blur"), water: blend("water"), calm: blend("calm"), road: near(SCENE.car, 0.75), run: driving.run, sky: skyBetween(i, j, f), time, dt });
        const wetSpots = FLOORS[at].ripples;
        if (wetSpots && resting && time > nextRipple) {
            const [x, z] = wetSpots[rippleCount++ % wetSpots.length];
            floor.ripple(x, z, 0.8);
            nextRipple = time + 1.7;
        }

        renderer.toneMapping = THREE.NoToneMapping;
        renderer.shadowMap.autoUpdate = true;
        pattern.render(renderer);
        renderer.toneMapping = THREE.NeutralToneMapping;
        // 倒影先画，影子也在这时更新，正面画时直接用
        renderer.shadowMap.autoUpdate = !floor.render(renderer, scene, camera);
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
        floor.dispose();
        pattern.dispose();
        environment.dispose();
        pmrem.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
        resetStage(root, sections);
    };
}
