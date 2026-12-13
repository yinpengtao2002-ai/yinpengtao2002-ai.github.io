#!/usr/bin/env python3
"""Bake Quaternius Universal Animation Library loops into the athlete rig.

Usage: python3 -I scripts/bake-mocap.py <AnimationLibrary_Godot_Standard.glb> src/game/mocap-clips.js

The library (CC0 1.0) is downloaded separately from https://quaternius.com.
Each clip is resampled at 30 fps and converted into the rig convention used by
src/three/athlete-rig.js: pelvis orientation plus local joint rotations, with
the T-pose arms corrected to the rig rest pose (arms hanging, palms forward).
"""
import json
import struct
import sys

import numpy as np

def load_glb(path):
    b = open(path, 'rb').read()
    ln = struct.unpack_from('<I', b, 12)[0]
    g = json.loads(b[20:20 + ln])
    off = 20 + ln
    bl = struct.unpack_from('<I', b, off)[0]
    binc = b[off + 8: off + 8 + bl]
    return g, binc

COMP = {5126: ('<f4', 4), 5123: ('<u2', 2), 5125: ('<u4', 4), 5121: ('u1', 1)}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

def accessor(g, binc, i):
    a = g['accessors'][i]
    bv = g['bufferViews'][a['bufferView']]
    dt, sz = COMP[a['componentType']]
    n = NC[a['type']]
    stride = bv.get('byteStride', sz * n)
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    raw = np.frombuffer(binc, dtype=np.uint8, count=stride * (a['count'] - 1) + sz * n, offset=off)
    out = np.empty((a['count'], n), dtype=np.float64)
    for k in range(a['count']):
        out[k] = np.frombuffer(raw[k * stride: k * stride + sz * n].tobytes(), dtype=dt)
    return out

def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw*bx + ax*bw + ay*bz - az*by, aw*by - ax*bz + ay*bw + az*bx, aw*bz + ax*by - ay*bx + az*bw, aw*bw - ax*bx - ay*by - az*bz])

def qinv(q):
    return np.array([-q[0], -q[1], -q[2], q[3]]) / np.dot(q, q)

def qrot(q, v):
    p = np.array([v[0], v[1], v[2], 0.0])
    r = qmul(qmul(q, p), qinv(q))
    return r[:3]

def qnorm(q):
    return q / np.linalg.norm(q)

def q_from_unit(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    d = np.dot(a, b)
    if d < -0.999999:
        axis = np.cross([1, 0, 0], a)
        if np.linalg.norm(axis) < 1e-6: axis = np.cross([0, 1, 0], a)
        axis /= np.linalg.norm(axis)
        return np.array([axis[0], axis[1], axis[2], 0.0])
    c = np.cross(a, b)
    q = np.array([c[0], c[1], c[2], 1 + d])
    return qnorm(q)

def slerp(a, b, t):
    d = np.dot(a, b)
    if d < 0: b = -b; d = -d
    if d > 0.9995: return qnorm(a + (b - a) * t)
    th = np.arccos(d)
    return (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / np.sin(th)


src, dst = sys.argv[1], sys.argv[2]
g, binc = load_glb(src)
nodes = g['nodes']
idx = {n.get('name'): i for i, n in enumerate(nodes)}
parent = {}
for i, n in enumerate(nodes):
    for c in n.get('children', []): parent[c] = i

RIG = [
    ("pelvis", "DEF-hips", None), ("spine", "DEF-spine.001", "pelvis"), ("chest", "DEF-spine.003", "spine"),
    ("neck", "DEF-neck", "chest"), ("head", "DEF-head", "neck"),
    ("clavL", "DEF-shoulder.L", "chest"), ("shoulderL", "DEF-upper_arm.L", "clavL"), ("elbowL", "DEF-forearm.L", "shoulderL"), ("wristL", "DEF-hand.L", "elbowL"),
    ("clavR", "DEF-shoulder.R", "chest"), ("shoulderR", "DEF-upper_arm.R", "clavR"), ("elbowR", "DEF-forearm.R", "shoulderR"), ("wristR", "DEF-hand.R", "elbowR"),
    ("hipL", "DEF-thigh.L", "pelvis"), ("kneeL", "DEF-shin.L", "hipL"), ("ankleL", "DEF-foot.L", "kneeL"),
    ("hipR", "DEF-thigh.R", "pelvis"), ("kneeR", "DEF-shin.R", "hipR"), ("ankleR", "DEF-foot.R", "kneeR"),
]
CHILD = {"DEF-upper_arm.L": "DEF-forearm.L", "DEF-forearm.L": "DEF-hand.L", "DEF-hand.L": "DEF-f_middle.01.L",
         "DEF-upper_arm.R": "DEF-forearm.R", "DEF-forearm.R": "DEF-hand.R", "DEF-hand.R": "DEF-f_middle.01.R",
         "DEF-thigh.L": "DEF-shin.L", "DEF-shin.L": "DEF-foot.L", "DEF-thigh.R": "DEF-shin.R", "DEF-shin.R": "DEF-foot.R"}

def rest_local(i):
    n = nodes[i]
    return (np.array(n.get('translation', [0, 0, 0]), float), np.array(n.get('rotation', [0, 0, 0, 1]), float), np.array(n.get('scale', [1, 1, 1]), float))

def world_of(locals_, i, cache):
    if i in cache: return cache[i]
    t, r, s = locals_[i]
    if i in parent:
        pt, pr, ps = world_of(locals_, parent[i], cache)
        out = (pt + qrot(pr, t * ps), qnorm(qmul(pr, r)), ps * s)
    else:
        out = (t, r, s)
    cache[i] = out
    return out

rest = {i: rest_local(i) for i in range(len(nodes))}
rc = {}
B = {name: world_of(rest, idx[name], rc) for _, name, _ in RIG}
B["DEF-spine.002"] = world_of(rest, idx["DEF-spine.002"], rc)
P = lambda name, cache=rc, loc=rest: world_of(loc, idx[name], cache)[0]

# Correction: T-pose bone -> rig rest (limbs hang along -Y, palms forward).
C = {}
for joint, name, _ in RIG:
    q = np.array([0, 0, 0, 1.0])
    if name in CHILD:
        d = P(CHILD[name]) - P(name)
        q = q_from_unit(d, np.array([0, -1.0, 0]))
        if name.startswith("DEF-hand"):
            s = name[-1]
            side = 1 if s == "L" else -1
            fingers = P("DEF-f_middle.01." + s) - P(name); fingers /= np.linalg.norm(fingers)
            across = P("DEF-f_index.01." + s) - P("DEF-f_pinky.01." + s)
            palm = np.cross(fingers, across) * side
            palm = qrot(q, palm / np.linalg.norm(palm)); palm[1] = 0
            if np.linalg.norm(palm) > 1e-6:
                q = qnorm(qmul(q_from_unit(palm, np.array([0, 0, 1.0])), q))
    C[joint] = q

def sample_channel(times, values, t, path, interp):
    if t <= times[0]: return values[0]
    if t >= times[-1]: return values[-1]
    k = np.searchsorted(times, t) - 1
    u = (t - times[k]) / (times[k + 1] - times[k])
    a, b = values[k], values[k + 1]
    if interp == "STEP": return a
    if path == 'rotation': return slerp(a, b, u)
    return a + (b - a) * u

hipHeight = P("DEF-hips")[1]
clips_out = {}
for anim in g['animations']:
    if anim['name'] not in ("Idle_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Walk_Loop"): continue
    chans = []
    dur = 0
    for c in anim['channels']:
        smp = anim['samplers'][c['sampler']]
        times = accessor(g, binc, smp['input'])[:, 0]
        vals = accessor(g, binc, smp['output'])
        dur = max(dur, times[-1])
        chans.append((c['target']['node'], c['target']['path'], times, vals, smp.get('interpolation', 'LINEAR')))
    fps = 30
    n = int(round(dur * fps))
    frames = []
    footY = {"L": [], "R": []}
    for f in range(n):
        t = f / fps
        loc = dict(rest)
        loc = {i: list(v) for i, v in rest.items()}
        for node, path, times, vals, interp in chans:
            v = sample_channel(times, vals, t, path, interp)
            k = {"translation": 0, "rotation": 1, "scale": 2}[path]
            loc[node][k] = np.array(v, float)
        loc = {i: tuple(v) for i, v in loc.items()}
        cache = {}
        R = {}
        for joint, name, _ in RIG:
            Wt, Wq, _s = world_of(loc, idx[name], cache)
            R[joint] = qnorm(qmul(qmul(Wq, qinv(B[name][1])), qinv(C[joint])))
        # rig spine carries the lower and middle spine.
        Wt2, Wq2, _ = world_of(loc, idx["DEF-spine.002"], cache)
        R2 = qnorm(qmul(Wq2, qinv(B["DEF-spine.002"][1])))
        R["spine"] = slerp(R["spine"], R2, 0.5)
        hips = world_of(loc, idx["DEF-hips"], cache)[0]
        out = {"p": [round(float(hips[0]), 4), round(float(hips[1] / hipHeight), 4), round(float(hips[2]), 4)]}
        q = []
        for joint, name, par in RIG:
            local = R[joint] if par is None else qnorm(qmul(qinv(R[par]), R[joint]))
            if local[3] < 0: local = -local
            q.extend(round(float(x), 4) for x in local)
        out["q"] = q
        frames.append(out)
        for s in "LR":
            footY[s].append(float(world_of(loc, idx["DEF-foot." + s], cache)[0][1]))
    # Foot strikes: first frame each foot reaches (near) its lowest height after swinging.
    strikes = {}
    for s in "LR":
        ys = np.array(footY[s])
        lo = ys.min()
        near = ys < lo + 0.012
        cands = [i for i in range(n) if near[i] and not near[(i - 1) % n]]
        strikes[s] = round(cands[0] / n, 4) if cands else None
    clips_out[anim['name']] = {"duration": round(float(dur), 4), "fps": fps, "strikes": strikes, "frames": frames}
    print(anim['name'], "dur", round(dur, 3), "frames", n, "strikes", strikes, "foot y range L", round(min(footY['L']), 3), round(max(footY['L']), 3))

out = {
    "source": "Quaternius Universal Animation Library (CC0 1.0), retargeted to the goalkeeper-landscape athlete rig",
    "joints": [j for j, _, _ in RIG],
    "clips": clips_out,
}
open(dst, "w").write("// Generated from the Quaternius Universal Animation Library (CC0 1.0): Idle,\n// Walk, Jog and Sprint loops retargeted to the athlete rig. Do not edit by hand.\nconst MOCAP_CLIP_DATA = " + json.dumps(out, separators=(",", ":")) + ";\nexport default MOCAP_CLIP_DATA;\n")
