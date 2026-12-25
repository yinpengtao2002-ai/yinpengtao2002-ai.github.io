import * as THREE from "three";
import { clamp, ease, lerp } from "./shared.js";

/**
 * 积木怎么从一屏走到下一屏。每块按 routes.json 里排好的路线走，路上互相不会穿过去。
 * routes.json 由 scripts/plan-home-stage.mjs 算出来；改了 poses.js 或这个文件要重新算。
 * scene.js 每帧用这里的函数摆积木，编排脚本和测试用同一套函数检查。
 */
const PI = Math.PI;
const euler = new THREE.Euler(), axis = new THREE.Vector3(), spin = new THREE.Quaternion();

/** 没出场的积木停在画面外多远。屏幕特别宽（带鱼屏、横过来的小手机）时再往外挪，不然会从两边露出来。 */
export const parkSpread = (mobile, aspect = 0) => (mobile ? 0.6 * Math.max(1, aspect / 0.8) : 1.25 * Math.max(1, aspect / 2.4));

/** 把 poses.js 里的摆法换成每块积木的位置、朝向和大小。blocks 是 [名字, 半高] 的列表；摆法里的 park 让没出场的停得更远。 */
export function resolvePose(definition, blocks, spread) {
    return blocks.map(([name, halfHeight], i) => {
        const side = i % 2 ? 1 : -1;
        const v = definition[name] || [side * ((side < 0 ? 25 : 17) + (i % 4) * 1.6) * spread * (definition.park || 1), halfHeight, -3 + (i % 5) * 1.3];
        return {
            p: new THREE.Vector3(v[0], v[1], v[2]),
            q: new THREE.Quaternion().setFromEuler(euler.set(v[3] || 0, v[4] || 0, v[5] || 0)),
            s: v[6] || 1,
        };
    });
}

/**
 * 第 n 块积木从 a 到 b 走到 f（0 到 1）时的样子，写进 out（position、quaternion、scale）。
 * 像用手拿：先提起来，平移过去，再放下。route = [起步, 用时, 提多高, 往前绕多远, 转多少]，前两个是百分数，后三个乘了 10。
 */
export function flyBlock(out, n, a, b, f, route) {
    if (!route) {
        // 两屏都没出场：待在两个停放点里更远的那个
        const spot = Math.abs(a.p.x) > Math.abs(b.p.x) ? a : b;
        out.position.copy(spot.p);
        out.quaternion.copy(spot.q);
        out.scale.setScalar(spot.s);
        return;
    }
    const [start, time, lift, forward, turn] = route;
    const u = clamp((f * 100 - start) / time, 0, 1), t = ease((u - 0.12) / 0.76), away = ease(u / 0.42) * ease((1 - u) / 0.42);
    out.position.lerpVectors(a.p, b.p, t);
    out.position.y += (away * lift) / 10;
    out.position.z += (away * forward) / 10;
    out.quaternion.slerpQuaternions(a.q, b.q, t);
    if (turn && t > 0 && t < 1) {
        axis.set(Math.sin(n * 2.1), Math.cos(n * 1.3), Math.sin(n * 0.7)).normalize();
        out.quaternion.premultiply(spin.setFromAxisAngle(axis, (Math.sin(PI * t) * turn) / 10));
    }
    out.scale.setScalar(lerp(a.s, b.s, t));
}

/** 离开有小球在跳的那屏时，前这么多进度用来让小球从跳到一半的地方升到空中（反过来就是落下）。 */
export const HOP_FADE = 0.18;
/** out 是小球在空中的位置，[x, y] 是它正跳到的位置，away 是离那屏多远。先往上走再平移，不会蹭到积木。 */
export function blendHop(out, { x, y }, away) {
    const k = clamp(away / HOP_FADE, 0, 1), side = ease((k - 0.45) / 0.55);
    out.set(lerp(x, out.x, side), lerp(y, out.y, ease(k / 0.55)), out.z * side);
}

/** 最后一屏的木盒从右边推进来：换屏进度 f 时的横向位置。 */
export const trayX = (f) => lerp(24, 0, ease((f - 0.06) / 0.46));
