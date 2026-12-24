import * as THREE from "three";
import { COLORS } from "./blocks.js";
import { RAILWAYS, SCENE } from "./poses.js";
import { clamp, ease } from "./shared.js";
import { ball, barrel, box, chip, crowd, join, paint, rod } from "./toys.js";

/**
 * 小火车：第一屏绕着名字跑，最后一屏绕着木盒跑，是同一列车。
 * 每屏一圈轨道（圆角长方形），跑一圈正好是那屏录像的长度，循环起来没有接缝。
 */
const PI = Math.PI, GAUGE = 0.27, GAP = 1.42, PUFFS = 14;

/** 圆角长方形的轨道：走了 s 远时在哪、朝哪。 */
export function createTrack({ halfX, halfZ, radius, z: centre }) {
    const a = halfX - radius, b = halfZ - radius, corner = (PI / 2) * radius, length = 4 * a + 4 * b + 4 * corner;
    // 四条直边：[长度, 起点那个角的圆心]，每条走完接一个弯。前面那条往右跑，然后逆时针
    const sides = [[2 * a, -a, b], [2 * b, a, b], [2 * a, a, -b], [2 * b, -a, -b]];
    return {
        length,
        /** 返回 [x, z, 朝向]，朝向 0 是往右。 */
        at(distance) {
            let s = ((distance % length) + length) % length, i = 0;
            while (i < 3 && s >= sides[i][0] + corner) s -= sides[i++][0] + corner;
            const [size, x, z] = sides[i], heading = (i * PI) / 2;
            if (s < size) return [x + Math.sin(heading) * radius + Math.cos(heading) * s, centre + z + Math.cos(heading) * radius - Math.sin(heading) * s, heading];
            const [, nextX, nextZ] = sides[(i + 1) % 4], angle = heading + (s - size) / radius;
            return [nextX + Math.sin(angle) * radius, centre + nextZ + Math.cos(angle) * radius, angle];
        },
    };
}

function ring({ halfX, halfZ, radius, z: centre }, offset) {
    const outline = (Target, grow) => {
        const path = new Target(), x = halfX + grow, z = halfZ + grow, r = radius + grow;
        path.moveTo(-x + r, -z);
        path.lineTo(x - r, -z); path.absarc(x - r, -z + r, r, -PI / 2, 0);
        path.lineTo(x, z - r); path.absarc(x - r, z - r, r, 0, PI / 2);
        path.lineTo(-x + r, z); path.absarc(-x + r, z - r, r, PI / 2, PI);
        path.lineTo(-x, -z + r); path.absarc(-x + r, -z + r, r, PI, PI * 1.5);
        return path;
    };
    const shape = outline(THREE.Shape, offset + 0.03);
    shape.holes.push(outline(THREE.Path, offset - 0.03));
    return paint(new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false, curveSegments: 20 }).rotateX(PI / 2).translate(0, 0.13, centre), "#8a8478");
}

const wheels = (...at) => at.flatMap((x) => [barrel(0.17, 0.62, COLORS.black, x, 0.3, 0, "z"), barrel(0.07, 0.66, COLORS.yellow, x, 0.3, 0, "z")]);
const engine = () => join(
    box(1.25, 0.14, 0.5, COLORS.black, 0, 0.36), barrel(0.27, 0.8, COLORS.bay, 0.2, 0.74, 0), barrel(0.29, 0.07, COLORS.yellow, 0.42, 0.74, 0), barrel(0.2, 0.05, COLORS.cream, 0.62, 0.74, 0),
    box(0.46, 0.72, 0.56, COLORS.red, -0.38, 0.5), box(0.6, 0.1, 0.7, COLORS.cream, -0.38, 1.22),
    rod(0.08, 0.3, COLORS.black, 0.36, 0.95), paint(new THREE.CylinderGeometry(0.15, 0.09, 0.14, 16).translate(0.36, 1.3, 0), COLORS.yellow), ball(0.1, COLORS.yellow, 0.02, 1.02, 0), ...wheels(-0.4, 0.02, 0.42),
);
const wagon = (paintwork, ...load) => join(box(1.12, 0.3, 0.56, paintwork, 0, 0.38), ...load, ...wheels(-0.32, 0.32));

export function createRailway(material) {
    const group = new THREE.Group();
    const lines = Object.entries(RAILWAYS).map(([key, plan]) => {
        const track = createTrack(plan), count = Math.round(track.length / 0.62), sleepers = crowd(chip(0.13, 0.06, 0.86, "#b98d5a"), material, count);
        const rails = new THREE.Mesh(join(ring(plan, GAUGE), ring(plan, -GAUGE)), material);
        rails.castShadow = rails.receiveShadow = true;
        group.add(rails, sleepers);
        return { key, plan, track, rails, sleepers, count };
    });
    const { cream, orange, green, plum, sky, pink, yellow, red } = COLORS;
    const cars = [
        engine(),
        wagon(yellow, box(0.36, 0.36, 0.36, red, -0.27, 0.68), box(0.36, 0.56, 0.36, sky, 0.2, 0.68)),
        wagon(green, ball(0.24, orange, -0.26, 0.86, 0), ball(0.24, pink, 0.26, 0.86, 0)),
        wagon(plum, barrel(0.16, 0.9, cream, 0, 0.8, -0.15), barrel(0.16, 0.9, cream, 0, 0.8, 0.17), barrel(0.16, 0.9, cream, 0, 1.06, 0.01)),
        wagon(red, box(0.8, 0.42, 0.44, cream, 0, 0.62), box(0.92, 0.09, 0.58, plum, 0, 1.04)),
    ].map((geometry) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
        return mesh;
    });
    const smoke = crowd(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ color: "#fffaf0", roughness: 0.9 }), PUFFS);
    group.add(smoke);
    let whistle = 9;

    return {
        group,
        cars,
        /** 点一下：一节一节跳起来，多冒点烟。 */
        toot() { whistle = 0; },
        update({ rises, time, dt, mobile }) {
            whistle += dt;
            const scene = rises[SCENE.more] > 0.001 ? SCENE.more : SCENE.hero, rise = rises[scene];
            group.visible = rise > 0.001;
            if (!group.visible) return;
            const line = lines.find(({ key }) => key === (scene === SCENE.more ? "more" : mobile ? "phone" : "hero")), { track, plan, count } = line;
            for (const other of lines) other.rails.visible = other.sleepers.visible = other === line;
            line.rails.scale.y = Math.max(1e-3, ease(rise * 2));
            for (let i = 0; i < count; i++) {
                const [x, z, angle] = track.at((i / count) * track.length);
                line.sleepers.place(i, x, 0.01, z, ease(rise * 2 - i / count), angle);
            }
            const speed = track.length / plan.seconds, head = time * speed + plan.start, boost = whistle < 2 ? 1 - whistle / 2 : 0;
            cars.forEach((car, i) => {
                const [x, z, angle] = track.at(head - i * GAP), u = clamp((whistle - i * 0.09) / 0.45, 0, 1);
                car.position.set(x, 0.02 + Math.sin(u * PI) * 0.45 + Math.abs(Math.sin((time / plan.seconds) * PI * 60 + i)) * 0.012, z);
                car.rotation.set(0, angle, 0);
                car.scale.setScalar(Math.max(1e-3, ease(rise * 1.8 - 0.8 + (i ? 0 : 0.1))));
            });
            for (let i = 0; i < PUFFS; i++) {
                const every = plan.seconds / PUFFS, age = (((time - i * every) % plan.seconds) + plan.seconds) % plan.seconds, life = age / 1.9;
                const [x, z, angle] = track.at(head - age * speed);
                const size = life < 1 ? Math.sin(Math.sqrt(life) * PI) * 0.26 * (1 + boost * 0.9) * ease(rise * 2 - 1) : 0;
                smoke.place(i, x + Math.cos(angle) * 0.36, 1.45 + life * 1.05, z - Math.sin(angle) * 0.36, size);
            }
        },
    };
}
