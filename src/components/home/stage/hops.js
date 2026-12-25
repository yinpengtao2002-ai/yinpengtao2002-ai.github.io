/**
 * 小球沿着一串落脚点来回弹：重力不变，跳得高就飞得久，只在落脚点碰一下，碰到时压扁一点再弹起。
 * 落脚点是 [x, 顶面的高度, 踩着哪块积木]，小球走到头再原路跳回来。
 */
import { lerp } from "./shared.js";

export const BALL_RADIUS = 0.42;
/** 碰一下多久（秒）、球压扁多少。 */
const GRAVITY = 14, CONTACT = 0.1, SQUASH = 0.16;

/** press 是踩下去时脚下的积木矮多少，spring 是至少比落脚点高出多少。 */
export function createHops(stops, press = 0, spring = 0.55) {
    const points = [...stops, ...stops.slice(1, -1).reverse()];
    const hops = points.map(([ax, ay, from], i) => {
        const [bx, by, to] = points[(i + 1) % points.length];
        const peak = Math.max(ay, by) + spring + 0.2 * Math.abs(bx - ax);
        const rise = Math.sqrt((2 * (peak - ay)) / GRAVITY), air = rise + Math.sqrt((2 * (peak - by)) / GRAVITY);
        return { ax, ay, bx, from, to, peak, rise, air };
    });
    const natural = hops.reduce((sum, hop) => sum + CONTACT + hop.air, 0);
    // 一圈凑成整数帧（每秒 30 帧），录成循环动画时首尾对得上
    const seconds = Math.round(natural * 30) / 30, pace = natural / seconds;

    /** time 秒时球心的位置、压扁多少（1 是没压），以及它从哪块跳向哪块、走了多少。sink 是压扁让球心低了多少。 */
    function at(time) {
        let t = (((time % seconds) + seconds) % seconds) * pace, i = 0;
        while (i < hops.length - 1 && t >= CONTACT + hops[i].air) t -= CONTACT + hops[i++].air;
        const { ax, ay, bx, from, to, peak, rise, air } = hops[i];
        if (t < CONTACT) {
            const pressed = Math.sin((Math.PI * t) / CONTACT), sink = pressed * (press + BALL_RADIUS * SQUASH);
            return { x: ax, y: ay + BALL_RADIUS - sink, squash: 1 - pressed * SQUASH, press: pressed * press, sink, from, to, along: 0 };
        }
        const along = Math.min(1, (t - CONTACT) / air);
        return { x: lerp(ax, bx, along), y: peak + BALL_RADIUS - (GRAVITY / 2) * (along * air - rise) ** 2, squash: 1, press: 0, sink: 0, from, to, along };
    }

    /** 画 CSS 关键帧用的时刻：碰到、压到底、离开，再加空中的几个点。 */
    const moments = [];
    let start = 0;
    for (const { air } of hops) {
        moments.push(start, start + CONTACT / 2);
        for (let k = 0; k < 10; k++) moments.push(start + CONTACT + (air * k) / 10);
        start += CONTACT + air;
    }
    return { seconds, at, moments: [...moments.map((t) => t / pace), seconds] };
}
