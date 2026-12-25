/**
 * 每一屏的摆法。格式：[x, y, z, 绕x, 绕y, 绕z, 缩放]，没写到的积木退到画面外。
 * 屏的顺序和 HomeStage.tsx 里的 section 一一对应。
 */
import { createHops } from "./hops.js";
import { ease } from "./shared.js";

const H = Math.PI / 2;

export const SCENE = { hero: 0, car: 1, bridge: 2, charts: 3, goal: 4, contact: 5, more: 6 };

/** 图表制作工具那屏：同一套积木换四种图表，点一下换一种。小球总跟着最大的那个数。 */
export const CHART_KINDS = [
    { title: "柱状图", grid: "h", pose: {
        d3: [-2.8, 0.55, 0], E: [-1.4, 0.95, 0], A: [0, 1.3, 0], F: [1.4, 1.35, 0], B: [2.8, 1.7, 0], ball: [2.8, 3.82, 0],
    } },
    { title: "条形排名", grid: "v", pose: {
        B: [0, 3.68, 0, 0, 0, H, 0.98], F: [0, 2.62, 0, 0, 0, H, 0.98], A: [0, 1.56, 0, 0, 0, H, 0.98], E: [0, 0.5, 0, 0, 0, H, 0.98], ball: [-0.44, 4.59, 0],
    } },
    { title: "堆积柱图", grid: "h", pose: {
        E: [-2.6, 0.95, 0], d4: [-2.6, 2.25, 0], A: [-0.87, 1.3, 0], d2: [-0.87, 2.85, 0], F: [0.87, 1.35, 0], d1: [0.87, 3.15, 0],
        B: [2.6, 1.7, 0], d3: [2.6, 3.95, 0], ball: [2.6, 4.92, 0],
    } },
    { title: "气泡图", grid: "both", pose: {
        w1: [-2.6, 1.15, -0.1, H, 0, 0, 1.05], w2: [-1.15, 2.15, -0.1, H, 0, 0, 0.7], w3: [0.55, 1.75, -0.1, H, 0, 0, 1.45], w4: [2.75, 3.6, -0.1, H, 0, 0, 0.95],
        ball: [1.35, 3.45, 0, 0, 0, 0, 1.35], seal: [2.65, 1.5, -0.1, H, 0, 0, 1.3],
    } },
];
const CHART_BOARD = { card: [0, 2.63, -0.9, 0, 0, 0, 1.75] };
export const chartPose = (kind) => ({ ...CHART_KINDS[kind].pose, ...CHART_BOARD });

// 条形排名左边对齐：中心 = 左边线 + 长度的一半
{
    const left = -3.3, length = { B: 3.4, F: 2.7, A: 2.6, E: 1.9 };
    for (const [name, value] of Object.entries(length)) CHART_KINDS[1].pose[name][0] = left + (value * 0.98) / 2;
}

// 小球在开场一直在跳（heroHops），这里写的是它换屏时先升到的位置
const heroPose = (mobile) => (mobile
    ? { ball: [0, 7.4, 0.6], c: [-2.5, 1.25, 0], a: [0.06, 1.25, 0], s: [2.62, 1.25, 0], L: [-1.35, 4.25, 0], u: [1.1, 3.75, 0] }
    : { ball: [0, 5.4, 0.6], L: [-4.95, 1.75, 0, 0, 0.05], u: [-2.52, 1.25, 0, 0, -0.04], c: [-0.02, 1.25, 0, 0, 0.05], a: [2.5, 1.25, 0], s: [5.08, 1.25, 0, 0, -0.07] });

/** 守门员：短裤、半圆的肩膀、一个圆脑袋、两只圆手套。 */
const GOAL_POSE = {
    rl: [-2.5, 1.5, -1.6], rr: [2.5, 1.5, -1.6], bar: [0, 3.09, -1.6, 0, 0, H],
    d4: [0, 0.35, -0.8], half: [0, 0.7, -0.8, 0, 0, 0, 0.8], w1: [0, 2.02, -0.8, H - 0.1, 0, 0, 0.82], w3: [-1.3, 1.62, -0.5, H, 0, 0.38, 0.74], w4: [1.3, 1.62, -0.5, H, 0, -0.38, 0.74],
    ball: [0, 0.42, 3.4],
};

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
};
/**
 * 车那屏在公路上开：speed 每秒开多远，belt 是两旁风景多长重复一次，sway 是车前后窜一个来回几秒，
 * rise 是离这屏多近时风景开始长出来。
 */
export const DRIVE = { speed: 20, belt: 80, sway: 4, rise: 0.24 };
const BRIDGE_POSE = {
    A: [-3.25, 1.3, 0], d1: [-1.95, 3.05, 0], d2: [-0.65, 3.25, 0], d3: [0.65, 3.55, 0], d4: [1.95, 3.75, 0], B: [3.25, 1.7, 0], ball: [0, 6, 0.6],
};
/** 信浮在水上，小球升到它后面当月亮。 */
const CONTACT_POSE = {
    card: [0.2, 1.5, 0], flap: [0.2, 2.96, 0.26, 0, 0, 0, 0.965], seal: [0.2, 1.25, 0.45, H], ball: [2.9, 3.75, -2.6, 0, 0, 0, 2.9],
};
/** 收进木盒，横竖对齐，缝一样宽：一排是四根柱子和名字，一排是信、车和半圆，最前面隔出一条道给小球滚。 */
const ROLL = 5.45;
const TRAY_POSE = {
    park: 1.7, // 手机上这屏镜头拉得很远，没用上的积木也要躲远一点
    L: [-4.77, 0.495, -1.88, -H], u: [-2.45, 0.495, -1.38, -H], c: [0, 0.495, -1.38, -H], a: [2.39, 0.495, -1.38, -H], s: [4.79, 0.495, -1.38, -H],
    B: [-2.17, 0.43, -3.22, 0, 0, H, 0.82], F: [0.54, 0.43, -3.22, 0, 0, H, 0.82], A: [2.92, 0.43, -3.22, 0, 0, H, 0.82], E: [4.99, 0.43, -3.22, 0, 0, H, 0.82],
    card: [-3.75, 0.175, 1.39, -H, 0, 0, 0.88], flap: [-3.75, 0.402, 0.105, -H, 0, 0, 0.849], seal: [-3.75, 0.57, 1.61, 0, 0, 0, 0.88],
    ...carAt(1.37, 1.39),
    half: [5.77, 0.62, 1.39, -H, 0, H, 1.2],
    bar: [-3.27, 0.12, 2.86, 0, 0, H, 1.07], rl: [1.07, 0.12, 2.86, 0, 0, H, 1.07], rr: [4.34, 0.12, 2.86, 0, 0, H, 1.07], ball: [ROLL, 0.44, 3.41],
};
/** 小球在木盒里来回滚：time 秒时在哪，一圈正好是那屏录像的长度。push 是鼠标把它往哪边带。 */
export const rolled = (time, push = 0) => Math.max(-ROLL, Math.min(ROLL, ROLL * Math.cos((time / LOOP_SECONDS[SCENE.more]) * 2 * Math.PI) + push));

export const scenePoses = (mobile) => [
    heroPose(mobile), CAR_POSE, BRIDGE_POSE, chartPose(0), GOAL_POSE, CONTACT_POSE, TRAY_POSE,
];

/** 开场小球来回踩过的字母顶。U 中间是空的，所以踩它的左边和右边；手机上字母叠成两行，只踩够得着的。 */
const HERO_STOPS = {
    desktop: [[-5.62, 3.5, "L"], [-3.25, 2.5, "u"], [-1.72, 2.5, "u"], [0.05, 2.5, "c"], [2.6, 2.5, "a"], [5.05, 2.5, "s"]],
    phone: [[-2.02, 6, "L"], [0.32, 5, "u"], [1.88, 5, "u"], [3.1, 2.5, "s"]],
};
export const heroHops = (mobile) => createHops(HERO_STOPS[mobile ? "phone" : "desktop"], 0.05);
export const BRIDGE_HOPS = createHops([[-3.25, 2.6, "A"], [-1.95, 3.5, "d1"], [-0.65, 3.5, "d2"], [0.65, 4.1, "d3"], [1.95, 4.1, "d4"], [3.25, 3.4, "B"]], 0, 0.36);

/** 每屏的动作多久回到开头（秒），录像就录这么长。小球在跳的两屏跟着小球走。 */
export const LOOP_SECONDS = [heroHops(false).seconds, DRIVE.belt / DRIVE.speed, BRIDGE_HOPS.seconds, 7.2, 7, 8, 10];

/**
 * 布景占的地方：[x 从, 到, y 从, 到, z 从, 到]，飞过去的积木要绕开（scripts/home-stage-collision.mjs）。
 * WORLD_RISE 是离那屏多近时布景开始长出来。只有车那屏（路边的小城）和守门那屏（球网）有布景。
 */
const WORLD_RISE = { [SCENE.car]: DRIVE.rise, [SCENE.goal]: 0.2 };
export const worldRise = (scene, current) => (WORLD_RISE[scene] ? ease(1 - Math.abs(current - scene) / WORLD_RISE[scene]) : 0);
const FAR = 99;
export const solidWorld = (scene) => ({ [SCENE.car]: [[-FAR, FAR, 0, 4.4, -6, -2.15]], [SCENE.goal]: [[-2.52, 2.52, 0, 3, -2.9, -1.73]] })[scene] || [];

/**
 * 每屏给积木换的漆，一屏只留两三种颜色；没写的用积木自己的颜色（COLORS）。图表那屏四种图各写在 CHART_KINDS 里。
 * 换屏时边飞边变色。
 */
export const IVORY = "#f6efe0", WINE = "#7d2344";
const RED = "#e2412b", BLUE = "#2447c6", SKY = "#a9c8f0";
export const PAINTS = {
    [SCENE.bridge]: { A: WINE, B: WINE, d1: IVORY, d3: IVORY, d2: RED, d4: RED },
    [SCENE.goal]: { half: RED, d4: WINE, w1: IVORY, w3: IVORY, w4: IVORY },
    [SCENE.more]: { B: "#f4b41f" },
};
export const CHART_PAINTS = [
    { d3: BLUE, E: BLUE, A: BLUE, F: BLUE, B: RED },
    { E: BLUE, A: BLUE, F: BLUE, B: RED },
    { E: BLUE, A: BLUE, F: BLUE, B: BLUE, d4: SKY, d2: SKY, d1: SKY, d3: RED },
    { w1: BLUE, w2: BLUE, w3: BLUE, w4: SKY, seal: RED },
];

/**
 * 墙上画的远景，换屏时从一个慢慢变成下一个。sun 是 [x, y, 半径]（phone 是手机上的位置），light 是它的颜色；
 * far、near 是两层山比墙色深多少，far 最后一位是山有多明显；haze 是天边的颜色；
 * paint 依次是墙有多像天空（不受光影）、星星、球场。颜色都是线性值。
 */
const DOWN = [0, -5, 2];
export const SKIES = [
    { sun: DOWN, phone: DOWN, light: [1, 0.86, 0.58], far: [0.95, 0.76, 0.64, 0], near: [0.88, 0.56, 0.44], haze: [1, 0.8, 0.5], paint: [0, 0, 0] },
    { sun: [-5.6, 3.1, 2.1], phone: [-3.7, 3.7, 2.1], light: [1, 0.86, 0.58], far: [0.95, 0.76, 0.64, 1], near: [0.88, 0.56, 0.44], haze: [1, 0.7, 0.4], paint: [0, 0, 0] },
    { sun: [1, 0, 1.85], phone: [1, 0.1, 1.85], light: [1, 0.8, 0.4], far: [0.9, 0.7, 0.74, 0], near: [0.74, 0.48, 0.56], haze: [1, 0.62, 0.42], paint: [1, 0, 0] },
    { sun: DOWN, phone: DOWN, light: [1, 0.86, 0.58], far: [0.9, 0.92, 0.96, 0], near: [0.8, 0.84, 0.92], haze: [0.6, 0.75, 1], paint: [0, 0, 0] },
    { sun: DOWN, phone: DOWN, light: [1, 0.86, 0.58], far: [0.9, 0.92, 0.96, 0], near: [0.8, 0.84, 0.92], haze: [0.1, 0.4, 0.2], paint: [0, 0, 1] },
    { sun: DOWN, phone: DOWN, light: [1, 0.8, 0.46], far: [0.72, 0.74, 0.85, 0], near: [0.2, 0.22, 0.32], haze: [0.045, 0.085, 0.3], paint: [1, 1, 0] },
    { sun: DOWN, phone: DOWN, light: [1, 0.84, 0.52], far: [0.9, 0.9, 0.9, 0], near: [0.8, 0.8, 0.8], haze: [0.8, 0.2, 0.1], paint: [0, 0, 0] },
];

/** 海平面在镜头看向的那一点后面多远。 */
export const HORIZON = 2.2;

/** 单车归因那屏的示意数字：2.6 + 0.9 − 0.5 + 1.1 − 0.7 = 3.4，不是真实经营数据。 */
export const BRIDGE_LABELS = {
    A: ["上期", "2.6"], d1: ["海外占比", "+0.9"], d2: ["国内占比", "−0.5"], d3: ["海外单车", "+1.1"], d4: ["国内单车", "−0.7"], B: ["本期", "3.4"],
};

// 镜头：方位角、俯角、距离、看向的点；手机只换距离
export const CAMERAS = [
    [-9, 6, 19.8, 0, 2.1, 0], [33, 8.5, 16, 0, 1.75, 0], [-8, 6, 16.8, 0, 2.5, 0], [-7, 5, 17.6, 0, 2.5, 0], [0, 8, 14.8, 0, 1.75, -0.6], [-8, 6, 15.6, 0.9, 2, 0], [0, 81, 30, 0, 0, 0.2],
];
export const MOBILE_DISTANCE = [39, 33, 39, 42, 29, 40, 76];
export const SHIFT_X = [0, 0.19, 0.17, 0.17, 0.17, 0.13, 0];
export const SHIFT_Y = [0.05, 0.07, 0.03, 0.01, 0, 0.02, 0.105];
export const MOBILE_SHIFT_Y = [0.075, 0.1, 0.1, 0.1, 0.11, 0.1, 0.175];

export const WALL = ["#ece2cf", "#f4a248", "#f1b9a8", "#86ade2", "#1e7b4f", "#16235c", "#ece2cf"];
export const INK = ["#1b1a17", "#1b1a17", "#1b1a17", "#10192e", "#f8f2e4", "#f4ecd8", "#1b1a17"];
/** 主灯强度、主灯颜色、环境光、补光、墙面反过来照亮积木的光（和墙同色，影子才不发灰）、补光颜色（不写就是白的）。 */
export const LIGHTS = [
    [3.4, "#fff0d6", 0.22, 0.5, 0.95, "#ffcf96"], [2.7, "#fff3d8", 0.5, 0.7, 0], [2.9, "#ffe9d2", 0.3, 0.55, 0.9], [2.7, "#fff6ea", 0.3, 0.6, 0.9], [2.8, "#fffbe8", 0.3, 0.55, 1], [2.7, "#ffe9c8", 0.18, 0.25, 0.7], [2.7, "#fff0d6", 0.4, 0.6, 0.7, "#ffdcb0"],
];
/** 每屏的地面：gloss 反光多强，blur 倒影多糊，water 有没有水，calm 水波大小，ripples 是水里会起圈的地方。 */
export const FLOORS = [
    { gloss: 0.55, blur: 0.09, water: 0, calm: 1 }, { gloss: 0.95, blur: 0.035, water: 0, calm: 1 },
    { gloss: 0.5, blur: 0.05, water: 1, calm: 0.32, ripples: [[-3.25, 0], [3.25, 0]] },
    { gloss: 0.45, blur: 0.1, water: 0, calm: 0.3 }, { gloss: 0.22, blur: 0.2, water: 0, calm: 0.3 },
    { gloss: 0.5, blur: 0.05, water: 1, calm: 0.36, ripples: [[0.2, 0]] }, { gloss: 0.6, blur: 0.1, water: 0, calm: 0.4 },
];
