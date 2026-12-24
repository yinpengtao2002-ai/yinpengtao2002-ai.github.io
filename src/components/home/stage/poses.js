/**
 * 每一屏的摆法。格式：[x, y, z, 绕x, 绕y, 绕z, 缩放]，没写到的积木退到画面外。
 * 屏的顺序和 HomeStage.tsx 里的 section 一一对应。
 */
import { createHops } from "./hops.js";

const H = Math.PI / 2;

export const SCENE = { hero: 0, car: 1, bridge: 2, charts: 3, goal: 4, contact: 5, more: 6 };
export const LETTERS = ["L", "u", "c", "a", "s"];

const SIDE_BLOCKS = { d1: [-5.2, 0.45, -2.4, 0, 0.25], d4: [-5.25, 1.25, -2.4, 0, -0.15] };

/** 图表制作工具那屏：同一套积木换四种图表，点一下换一种。 */
export const CHART_KINDS = [
    { title: "柱状图", grid: "h", pose: {
        d3: [-2.8, 0.55, 0], E: [-1.4, 0.95, 0], A: [0, 1.3, 0], F: [1.4, 1.35, 0], B: [2.8, 1.7, 0],
        ...SIDE_BLOCKS, ball: [-5.2, 2.02, -2.4],
    } },
    { title: "条形排名", grid: "v", pose: {
        B: [0, 3.68, 0, 0, 0, H, 0.98], F: [0, 2.62, 0, 0, 0, H, 0.98], A: [0, 1.56, 0, 0, 0, H, 0.98], E: [0, 0.5, 0, 0, 0, H, 0.98],
        ...SIDE_BLOCKS, ball: [-5.2, 2.02, -2.4], d3: [-6.6, 0.55, -3.4],
    } },
    { title: "堆积柱图", grid: "h", pose: {
        E: [-2.6, 0.95, 0], d4: [-2.6, 2.25, 0], A: [-0.87, 1.3, 0], d2: [-0.87, 2.85, 0], F: [0.87, 1.35, 0], d1: [0.87, 3.15, 0],
        B: [2.6, 1.7, 0], d3: [2.6, 3.95, 0], ball: [-5.2, 0.42, -2.4],
    } },
    { title: "气泡图", grid: "both", pose: {
        w1: [-2.6, 1.15, -0.1, H, 0, 0, 1.05], w2: [-1.15, 2.15, -0.1, H, 0, 0, 0.7], w3: [0.55, 1.75, -0.1, H, 0, 0, 1.45], w4: [2.75, 3.6, -0.1, H, 0, 0, 0.95],
        ball: [1.35, 3.45, 0, 0, 0, 0, 1.35], seal: [2.65, 1.5, -0.1, H, 0, 0, 1.3],
        ...SIDE_BLOCKS,
    } },
];
const CHART_BOARD = { card: [0, 2.63, -0.9, 0, 0, 0, 1.75] };
/** 手机屏幕窄，两侧的陪衬只会露出半截，所以不放。 */
const without = (pose, names) => Object.fromEntries(Object.entries(pose).filter(([name]) => !names.includes(name)));
const onlyCentre = (pose) => without(pose, Object.keys(pose).filter((name) => Math.abs(pose[name][0]) > 4));
export const chartPose = (kind, mobile) => ({ ...(mobile ? onlyCentre(CHART_KINDS[kind].pose) : CHART_KINDS[kind].pose), ...CHART_BOARD });

// 条形排名左边对齐：中心 = 左边线 + 长度的一半
{
    const left = -3.3, length = { B: 3.4, F: 2.7, A: 2.6, E: 1.9 };
    for (const [name, value] of Object.entries(length)) CHART_KINDS[1].pose[name][0] = left + (value * 0.98) / 2;
}

function heroPose(mobile) {
    // 小球在这一屏一直在跳（heroHops），这里写的是它换屏时先升到的位置
    return mobile
        ? {
            ball: [0, 7.4, 0.6], c: [-2.5, 1.25, 0], a: [0.06, 1.25, 0], s: [2.62, 1.25, 0], L: [-1.35, 4.25, 0], u: [1.1, 3.75, 0],
            A: [-3.6, 1.3, -3.4], half: [-3.6, 2.6, -3.4], F: [4.1, 1.35, -3.2], tri: [4.1, 2.7, -3.2], w1: [-3.1, 0.18, 2.7],
        }
        : {
            ball: [0, 5.4, 0.6], L: [-4.95, 1.75, 0, 0, 0.05], u: [-2.52, 1.25, 0, 0, -0.04], c: [-0.02, 1.25, 0, 0, 0.05], a: [2.5, 1.25, 0], s: [4.98, 1.25, 0, 0, -0.07],
            A: [-7.6, 1.3, -3.4, 0, 0.2], half: [-7.6, 2.6, -3.4, 0, 0.2], F: [8.1, 1.35, -3.6, 0, -0.15], tri: [8.1, 2.7, -3.6, 0, -0.15],
            d3: [7, 0.55, 0.5, 0, -0.25], d1: [7, 1.55, 0.5, 0, 0.2], w1: [6, 0.18, 2.5], w2: [6, 0.54, 2.5],
            d2: [-7.6, 0.25, 0.4, 0, -0.2], d4: [-7.6, 0.85, 0.4, 0, 0.25], bar: [4.6, 0.09, 3.4, 0, 0.1, H], w3: [7.6, 0.55, 2.4, H, 0, 0],
        };
}

function goalPose(mobile) {
    const z = mobile ? 0.52 : 0.7;
    const crowd = [["L", -5.07, 1.75], ["u", -2.64, 1.25], ["c", -0.11, 1.25], ["a", 2.4, 1.25], ["s", 4.86, 1.25]];
    return {
        rl: [-2.5, 1.5, -1.6], rr: [2.5, 1.5, -1.6], bar: [0, 3.09, -1.6, 0, 0, H],
        d4: [0, 0.35, -0.8], d3: [0, 1.25, -0.8], w1: [0, 2.35, -0.8, H], d2: [-1.06, 1.62, -0.8, 0, 0, 0.35], d1: [1.14, 1.62, -0.8, 0, 0, -0.35],
        ...Object.fromEntries(crowd.map(([name, x, y]) => [name, [x * z, y * z, -4.3, 0, 0, 0, z]])),
        ball: [0, 0.42, 3.4],
    };
}

/** 积木车四块车身的中心，车轮的半径、轴的位置，还有车身从哪两处切开（正好是前门的两条门缝）。形状在 car.js。 */
export const CAR_SEATS = { slab: [0.365, 0.62], nose: [1.9, 0.62], tail: [-1.58, 0.65], roof: [-0.63, 1.38] };
export const CAR_WHEELS = { radius: 0.405, axles: [-1.71, 1.71], cuts: [-0.27, 1.0] };
const carAt = (x, z) => {
    const [rear, front] = CAR_WHEELS.axles, { radius } = CAR_WHEELS, wheel = (axle, side) => [x + axle, radius, z + side * 0.93, H, 0, 0, radius / 0.55];
    return {
        ...Object.fromEntries(Object.entries(CAR_SEATS).map(([name, [seatX, seatY]]) => [name, [x + seatX, seatY, z]])),
        w1: wheel(rear, 1), w2: wheel(front, 1), w3: wheel(rear, -1), w4: wheel(front, -1),
    };
};
const CAR_POSE = {
    park: 1.8, // 镜头侧得多，不停远一点会从左边露出来
    ...carAt(0, 0),
    F: [-5.2, 1.35, -3.8], E: [-7.1, 0.95, -3.8], tri: [-7.1, 1.9, -3.8], d3: [2.2, 0.55, -4], d4: [2.2, 1.45, -4], rl: [3.6, 1.5, -3.8], ball: [3.6, 3.42, -3.8],
};
const BRIDGE_POSE = {
    A: [-3.25, 1.3, 0], d1: [-1.95, 3.05, 0], d2: [-0.65, 3.25, 0], d3: [0.65, 3.55, 0], d4: [1.95, 3.75, 0], B: [3.25, 1.7, 0], ball: [0, 6, 0.6],
};
const CONTACT_POSE = {
    card: [0.2, 1.5, 0], flap: [0.2, 2.96, 0.26, 0, 0, 0, 0.965], seal: [0.2, 1.25, 0.45, H],
    w1: [4.25, 0.18, -0.9], rl: [4.25, 1.44, -0.9, 0, 0, 0, 0.72], ball: [4.25, 2.94, -0.9], half: [4.25, 3.36, -0.9],
    B: [-4.6, 0.5, -3.4, 0, 0.1, H], A: [-4.4, 1.5, -3.4, 0, -0.08, H], d3: [-4.1, 2.55, -3.4, 0, 0.2],
};
const TRAY_POSE = {
    L: [-5.6, 0.48, -1.95, -H], u: [-3.3, 0.48, -1.45, -H], c: [-0.9, 0.48, -1.45, -H], a: [1.55, 0.48, -1.45, -H], s: [3.95, 0.48, -1.45, -H],
    B: [-2.75, 0.5, -3.3, 0, 0, H], A: [0.4, 0.5, -3.3, 0, 0, H], E: [2.8, 0.5, -3.3, 0, 0, H], F: [5.95, 0.5, -2.3, H], d2: [4.4, 0.25, -3.3],
    card: [-4.3, 0.2, 1.5, -H], flap: [-4.3, 0.47, 0.04, -H, 0, 0, 0.965], seal: [-4.3, 0.66, 1.72], half: [-0.6, 0.5, 1.15, -H, 0, H], tri: [-0.7, 0, 2.95],
    ...carAt(2.55, 1.15),
    d1: [5.95, 0.45, -0.3], d3: [5.95, 0.55, 0.85], d4: [5.95, 0.35, 2], ball: [5.95, 0.44, 3.1],
    bar: [2.6, 0.13, 3.62, 0, 0, H], rl: [4, 0.13, 3.3, 0, 0, H], rr: [4, 0.13, 2.95, 0, 0, H],
};

export const scenePoses = (mobile) => [
    heroPose(mobile), mobile ? without(CAR_POSE, ["E", "tri", "d3", "d4", "rl", "ball"]) : CAR_POSE, BRIDGE_POSE, chartPose(0, mobile),
    goalPose(mobile), mobile ? without(CONTACT_POSE, ["B", "A", "d3"]) : CONTACT_POSE, TRAY_POSE,
];

/** 开场小球来回踩过的字母顶。U 中间是空的，所以踩它的左边和右边；手机上字母叠成两行，只踩够得着的。 */
const HERO_STOPS = {
    desktop: [[-5.62, 3.5, "L"], [-3.25, 2.5, "u"], [-1.72, 2.5, "u"], [0.05, 2.5, "c"], [2.6, 2.5, "a"], [4.95, 2.5, "s"]],
    phone: [[-2.02, 6, "L"], [0.32, 5, "u"], [1.88, 5, "u"], [3.1, 2.5, "s"]],
};
export const heroHops = (mobile) => createHops(HERO_STOPS[mobile ? "phone" : "desktop"], 0.05);
export const BRIDGE_HOPS = createHops([[-3.25, 2.6, "A"], [-1.95, 3.5, "d1"], [-0.65, 3.5, "d2"], [0.65, 4.1, "d3"], [1.95, 4.1, "d4"], [3.25, 3.4, "B"]]);

/** 单车归因那屏的示意数字：2.6 + 0.9 − 0.5 + 1.1 − 0.7 = 3.4，不是真实经营数据。 */
export const BRIDGE_LABELS = {
    A: ["上期单车", "2.6"], d1: ["海外占比", "+0.9"], d2: ["国内占比", "−0.5"], d3: ["海外单车", "+1.1"], d4: ["国内单车", "−0.7"], B: ["本期单车", "3.4"],
};

// 镜头：方位角、俯角、距离、看向的点；手机只换距离
export const CAMERAS = [
    [-9, 6, 23.5, 0, 2, 0], [31, 11, 18, 0, 1.75, 0], [-11, 7, 18.5, 0, 2.2, 0], [-7, 5, 19.5, 0, 2.3, 0], [0, 8, 17, 0, 1.75, -0.6], [-13, 7, 18.5, 0.9, 2, 0], [0, 74, 32, 0, 0, 0.2],
];
export const MOBILE_DISTANCE = [39, 29, 39, 42, 29, 40, 73];
export const SHIFT_X = [0, 0.19, 0.17, 0.17, 0.17, 0.13, 0];
export const SHIFT_Y = [0.03, -0.01, 0.03, 0.01, 0, 0.02, 0.12];
export const MOBILE_SHIFT_Y = [0.075, 0.1, 0.1, 0.1, 0.11, 0.1, 0.175];

export const WALL = ["#ece2cf", "#f2b62c", "#f1c3ba", "#86ade2", "#23895a", "#1d2c66", "#df3f2a"];
export const INK = ["#1b1a17", "#1b1a17", "#1b1a17", "#10192e", "#f8f2e4", "#f4ecd8", "#fff6e6"];
// 主灯强度、主灯颜色、环境光、补光
export const LIGHTS = [
    [3.4, "#fff0d6", 0.4, 0.45], [2.7, "#fff3d8", 0.5, 0.7], [2.7, "#fff2e2", 0.5, 0.65], [2.5, "#fff6ea", 0.55, 0.7], [2.2, "#fffbe8", 0.5, 0.6], [2.6, "#ffd9a0", 0.24, 0.25], [2.7, "#fff0d6", 0.55, 0.7],
];
/** 每屏的地面：gloss 反光多强，blur 倒影多糊，water 有没有水，calm 水波大小，ripples 是水里会起圈的地方。 */
export const FLOORS = [
    { gloss: 0.8, blur: 0.07, water: 0, calm: 1 }, { gloss: 0.95, blur: 0.012, water: 0, calm: 1 },
    { gloss: 0.5, blur: 0.05, water: 1, calm: 0.32, ripples: [[-3.25, 0], [3.25, 0]] },
    { gloss: 0.45, blur: 0.1, water: 0, calm: 0.3 }, { gloss: 0.22, blur: 0.2, water: 0, calm: 0.3 },
    { gloss: 0.5, blur: 0.05, water: 1, calm: 0.42, ripples: [[4.25, -0.9], [0.2, 0]] }, { gloss: 0.6, blur: 0.1, water: 0, calm: 0.4 },
];
