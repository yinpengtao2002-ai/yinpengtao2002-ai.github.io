import { describe, expect, it } from "vitest";
import { createShot3D, createShot3DDirector } from "../src/game/shot-3d-director.js";
import {
  GOAL_CAGE_POINTS,
  GOAL_FRAME_SEGMENTS,
  getGoalRoofHeightAtZ,
  getGoalSideHalfWidthAtZ,
} from "../src/physics/goal-net-geometry.js";
import { RAPIER_GOAL, createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";
import {
  GLOVE_ANATOMY,
  getGloveColliderLayout,
  getGloveThumbLayout,
} from "../src/config/glove-anatomy.js";

describe("Rapier goalkeeper world", () => {
  it("bounces a scored ball off the turf without burying it for a frame", async () => {
    const w = await createRapierGoalkeeperWorld();
    try {
      const radius = .11;
      w.launchShot({origin:{x:1.6,y:1.4,z:4.2}, radius, velocity:{x:0,y:.5,z:18}});
      let lowest = Infinity, rebound = 0;
      for (let i = 0; i < 240; i++) {
        w.step(1/120);
        const ball = w.getBallState();
        if (ball.outcome !== "goal") continue;
        lowest = Math.min(lowest, ball.position.y);
        if (ball.position.y < .18) rebound = Math.max(rebound, ball.velocity.y);
      }
      expect(lowest).toBeLessThan(radius + .005);
      expect(lowest).toBeGreaterThan(radius - .005);
      expect(rebound).toBeGreaterThan(.5);
    } finally { w.dispose(); }
  });
  it("counts a ball that bounces right on the goal line", async () => {
    const w = await createRapierGoalkeeperWorld();
    try {
      for (let up = 0.2; up < 0.8; up += 0.02) {
        w.resetBall();
        w.launchShot({ origin: { x: -2.9, y: up, z: 4.55 }, radius: 0.11, velocity: { x: -1, y: -6.5, z: 2.4 } });
        let lowest = Infinity;
        for (let i = 0; i < 120 && w.getBallState().live; i++) {
          w.step(1 / 120);
          lowest = Math.min(lowest, w.getBallState().position.y);
        }
        expect(w.getBallState().outcome, `from ${up.toFixed(2)}, lowest ${lowest.toFixed(3)}`).toBe("goal");
      }
    } finally { w.dispose(); }
  });

  it("creates rigid colliders for only the legal front goal frame", async () => {
    const world = await createRapierGoalkeeperWorld();

    expect(world.goalFrameColliders.map((entry) => entry.name)).toEqual(
      GOAL_FRAME_SEGMENTS.map((segment) => segment.name),
    );
    expect(world.goalFrameColliders).toHaveLength(3);
    expect(world.goalFrameColliders.every((entry) => entry.collider && entry.body)).toBe(true);
    expect(world.goalFrameColliders.some((entry) => entry.name.includes("rear"))).toBe(false);

    world.dispose();
  });

  it("builds mirrored anatomical colliders for each named finger and both thumb segments", async () => {
    const world = await createRapierGoalkeeperWorld();
    const expectedParts = [
      "palm",
      "wrist",
      "index",
      "middle",
      "ring",
      "little",
      "thumb-proximal",
      "thumb-distal",
    ];
    const left = world.gloveParts.filter((part) => part.side === "left");
    const right = world.gloveParts.filter((part) => part.side === "right");

    expect(left.map((part) => part.part)).toEqual(expectedParts);
    expect(right.map((part) => part.part)).toEqual(expectedParts);
    expectedParts.forEach((name) => {
      const leftPart = left.find((part) => part.part === name);
      const rightPart = right.find((part) => part.part === name);
      expect(leftPart.offset.x).toBeCloseTo(-rightPart.offset.x);
      expect(leftPart.offset.y).toBeCloseTo(rightPart.offset.y);
    });
    expect(left.find((part) => part.part === "index").offset.x).toBeGreaterThan(0);
    expect(left.find((part) => part.part === "little").offset.x).toBeLessThan(0);
    expect(left.find((part) => part.part === "thumb-distal").offset.x)
      .toBeGreaterThan(left.find((part) => part.part === "thumb-proximal").offset.x);
    expect(left.filter((part) => part.part.startsWith("thumb")).every((part) => part.shape === "capsule")).toBe(true);

    world.dispose();
  });

  it("uses a human-like outward thumb bend and a cuff-shaped wrist collider", () => {
    expect(GLOVE_ANATOMY.thumb.distalAngle).toBeGreaterThan(GLOVE_ANATOMY.thumb.proximalAngle);

    ["left", "right"].forEach((side) => {
      const thumb = getGloveThumbLayout(side);
      const wrist = getGloveColliderLayout(side).find((part) => part.part === "wrist");
      const thumbDirection = side === "left" ? 1 : -1;

      expect((thumb.tip.x - thumb.joint.x) * thumbDirection)
        .toBeGreaterThan((thumb.joint.x - thumb.root.x) * thumbDirection * 0.55);
      expect(Math.abs(wrist.direction.x)).toBeCloseTo(1);
      expect(wrist.direction.y).toBeCloseTo(0);
      expect(wrist.halfLength).toBeGreaterThan(wrist.radius * 0.65);
    });
  });

  it("uses sensor-only glove colliders so one manual solver owns the save impulse", async () => {
    const world = await createRapierGoalkeeperWorld();

    expect(world.gloveParts.length).toBeGreaterThan(0);
    expect(world.gloveParts.every((part) => part.collider?.isSensor())).toBe(true);

    world.dispose();
  });

  it("reports the exact anatomical surface for palm, finger, and thumb contacts", async () => {
    const scenarios = [
      { side: "left", part: "palm" },
      { side: "left", part: "index" },
      { side: "right", part: "little" },
      { side: "right", part: "thumb-distal" },
    ];

    for (const scenario of scenarios) {
      const world = await createRapierGoalkeeperWorld();
      world.setSaveAssist({ enabled: false, margin: 0 });
      world.setGloveTarget({ x: 0, y: 1.25, z: 3.15 });
      world.step(1 / 30);
      const layout = getGloveColliderLayout(scenario.side);
      const targetPart = layout.find((part) => part.part === scenario.part);
      const handX = scenario.side === "left" ? -0.3 : 0.3;
      const target = {
        x: handX + targetPart.offset.x,
        y: 1.25 + targetPart.offset.y,
      };

      world.launchShot({
        origin: { ...target, z: 2.35 },
        target: { ...target, z: 4.65 },
        velocity: { x: 0, y: 0, z: 46 }, // far too hard to hold
        angularVelocity: { x: 0, y: 10, z: 0 },
        curveForce: { x: 0, y: 0, z: 0 },
        radius: 0.11,
      });

      let contact = null;
      for (let frame = 0; frame < 12 && !contact; frame += 1) {
        world.step(1 / 120);
        const candidate = world.getBallState().lastContact;
        if (candidate?.type === "glove") contact = candidate;
      }

      expect(contact?.side).toBe(scenario.side);
      expect(contact?.part).toBe(scenario.part);
      expect(contact?.colliderShape).toBe(targetPart.shape);
      expect(contact?.colliderRadius).toBeCloseTo(targetPart.radius);
      expect(contact?.colliderCenter).toBeTruthy();
      expect(Math.hypot(
        contact.contactPoint.x - contact.colliderCenter.x,
        contact.contactPoint.y - contact.colliderCenter.y,
        contact.contactPoint.z - contact.colliderCenter.z,
      )).toBeCloseTo(targetPart.radius, 3);

      world.dispose();
    }
  });

  it("launches a dynamic ball that advances from the shooter toward the goal", async () => {
    const world = await createRapierGoalkeeperWorld();
    const shot = createShot3DDirector({ seed: 2, elapsed: 10 }).currentShot;

    world.launchShot(shot.ballPlan);
    world.step(1 / 30);
    const ball = world.getBallState();

    expect(ball.live).toBe(true);
    expect(ball.position.z).toBeGreaterThan(shot.origin.z);
    // A penalty from 11 m: real match pace, not a machine-gun launcher.
    expect(ball.velocity.z).toBeGreaterThan(12);
    expect(ball.velocity.z).toBeLessThan(32);

    world.dispose();
  });

  it("keeps curved shots in a plausible football corridor instead of exploding sideways", async () => {
    const world = await createRapierGoalkeeperWorld();
    const shot = createShot3DDirector({ seed: 14, elapsed: 16 }).currentShot;

    world.launchShot(shot.ballPlan);
    for (let i = 0; i < 36; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(Math.abs(ball.position.x)).toBeLessThan(3.8);
    expect(ball.position.y).toBeGreaterThan(0);
    expect(ball.position.y).toBeLessThan(4);
    expect(ball.position.z).toBeGreaterThan(-20);

    world.dispose();
  });

  it("keeps low balls on the field instead of falling through the ground", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.launchShot({
      origin: { x: 0, y: 0.38, z: 1.4 },
      target: { x: 0, y: 0.1, z: 2.4 },
      velocity: { x: 0, y: -4.2, z: 1.2 },
      angularVelocity: { x: 8, y: 0, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 90; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.position.y).toBeGreaterThanOrEqual(0.09);
    expect(ball.velocity.y).toBeGreaterThan(-1.2);

    world.dispose();
  });

  it("side-parries an offset waiting block without always driving it forward", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0.22, y: 1.25, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0, y: 1.25, z: 2.25 },
      target: { x: 0, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 30 },
      angularVelocity: { x: 0, y: 14, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 24; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.lastContact?.type).toBe("glove");
    expect(ball.lastContact?.eventId).toBeTypeOf("number");
    expect(ball.lastContact.ballCenter).toBeTruthy();
    expect(ball.lastContact.gloveCenter).toBeTruthy();
    expect(ball.lastContact.contactPoint).toBeTruthy();
    expect(ball.lastContact.ballRadius).toBeCloseTo(0.11);
    expect(ball.lastContact.overlapDepth).toBeGreaterThanOrEqual(0);
    expect(ball.outcome).toBe("deflected");
    expect(Math.abs(ball.velocity.x)).toBeGreaterThan(2.5);
    expect(Math.abs(ball.velocity.x)).toBeLessThan(9);
    expect(ball.velocity.z).toBeLessThan(2);
    expect(ball.velocity.z).toBeGreaterThan(-6.5);
    expect(ball.velocity.y).toBeGreaterThan(-1.2);
    expect(ball.lastContact.strength).toBeGreaterThan(9);
    expect(ball.lastContact.strength).toBeLessThan(38);

    const contactEventId = ball.lastContact.eventId;
    for (let i = 0; i < 12; i += 1) world.step(1 / 120);
    expect(world.getBallState().lastContact?.eventId).toBe(contactEventId);

    world.dispose();
  });

  it("catches the ball when it is perfectly centered in the glove pocket", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0, y: 1.25, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0, y: 1.25, z: 2.35 },
      target: { x: 0, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 22 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 18; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.lastContact?.type).toBe("catch");
    expect(ball.outcome).toBe("saved");
    expect(Math.hypot(ball.velocity.x, ball.velocity.y, ball.velocity.z)).toBeLessThan(0.8);
    expect(ball.lastContact.catchQuality).toBeGreaterThan(0.75);
    expect(ball.lastContact.ballCenter.x).toBeCloseTo(0);
    expect(ball.lastContact.ballCenter.y).toBeCloseTo(1.25, 1);
    expect(ball.lastContact.gloveCenter).toMatchObject({ x: 0, y: 1.25, z: 3.15 });
    expect(ball.lastContact.ballRadius).toBeCloseTo(0.11);
    expect(ball.lastContact.overlapDepth).toBeGreaterThan(0.18);

    world.dispose();
  });

  it("still catches near-center pocket hits so the branch is reachable in play", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0.06, y: 1.25, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0, y: 1.25, z: 2.35 },
      target: { x: 0, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 26 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 18; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.lastContact?.type).toBe("catch");
    expect(ball.outcome).toBe("saved");
    expect(ball.lastContact.catchQuality).toBeGreaterThan(0.55);

    world.dispose();
  });

  it("credits lower-edge visual glove overlaps instead of letting them become goals", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0, y: 1.53, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0, y: 1.25, z: 2.35 },
      target: { x: 0, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 28 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 80; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.outcome).toBe("saved");
    expect(ball.lastContact?.type).toBe("glove");
    expect(ball.lastContact?.contactSource).toBe("visual-pocket");
    expect(ball.lastContact?.part).not.toBe("visual-pocket");
    expect(ball.lastContact?.colliderCenter).toBeTruthy();
    expect(ball.lastContact?.colliderRadius).toBeGreaterThan(0);
    expect(ball.lastContact?.replayBallCenter).toBeTruthy();
    expect(Math.hypot(
      ball.lastContact.replayBallCenter.x - ball.lastContact.colliderCenter.x,
      ball.lastContact.replayBallCenter.y - ball.lastContact.colliderCenter.y,
      ball.lastContact.replayBallCenter.z - ball.lastContact.colliderCenter.z,
    )).toBeLessThan(ball.lastContact.ballRadius + ball.lastContact.colliderRadius);
    expect(ball.lastContact?.saveResolution).toBe("glove-deflected-away-from-goal");

    world.dispose();
  });

  it("keeps a narrow glove miss as a goal when save assist is disabled", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setSaveAssist({ enabled: false, margin: 0.18 });
    world.setGloveTarget({ x: 0, y: 1.25, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0.7, y: 1.25, z: 2.35 },
      target: { x: 0.7, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 28 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 80; i += 1) world.step(1 / 120);
    const ball = world.getBallState();

    expect(ball.outcome).toBe("goal");
    expect(ball.lastContact?.assisted).not.toBe(true);

    world.dispose();
  });

  it("turns a narrow glove miss into an outward parry when save assist is enabled", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setSaveAssist({ enabled: true, margin: 0.18 });
    world.setGloveTarget({ x: 0, y: 1.25, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0.7, y: 1.25, z: 2.35 },
      target: { x: 0.7, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 28 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 24; i += 1) world.step(1 / 120);
    const ball = world.getBallState();

    expect(["deflected", "saved"]).toContain(ball.outcome);
    expect(ball.lastContact).toMatchObject({
      type: "glove",
      contactSource: "save-assist",
      assisted: true,
    });
    expect(ball.lastContact.part).not.toBe("save-assist");
    expect(ball.lastContact.colliderCenter).toBeTruthy();
    expect(ball.lastContact.colliderRadius).toBeGreaterThan(0);
    expect(ball.lastContact.replayBallCenter).toBeNull();
    expect(ball.velocity.z).toBeLessThan(0);

    world.dispose();
  });

  it("does not assist a shot outside the configured save margin", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setSaveAssist({ enabled: true, margin: 0.18 });
    world.setGloveTarget({ x: 0, y: 1.25, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0.82, y: 1.25, z: 2.35 },
      target: { x: 0.82, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 28 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 80; i += 1) world.step(1 / 120);
    const ball = world.getBallState();

    expect(ball.outcome).toBe("goal");
    expect(ball.lastContact?.assisted).not.toBe(true);

    world.dispose();
  });

  it("adds a controlled sideways slap only when the glove swipes quickly into the save", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: -0.8, y: 1.25, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0, y: 1.25, z: 2.7 },
      target: { x: 0, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 24 },
      angularVelocity: { x: 0, y: 14, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });
    world.setGloveTarget({ x: 0.25, y: 1.25, z: 3.15 });

    for (let i = 0; i < 18; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.lastContact?.type).toBe("glove");
    expect(ball.outcome).toBe("deflected");
    expect(Math.abs(ball.velocity.x)).toBeGreaterThan(4);
    expect(Math.abs(ball.velocity.x)).toBeLessThan(14);
    expect(ball.velocity.z).toBeLessThan(2);
    expect(ball.velocity.z).toBeGreaterThan(-8);
    expect(ball.velocity.y).toBeGreaterThan(-1.2);
    expect(ball.lastContact.strength).toBeGreaterThan(34);
    expect(ball.lastContact.strength).toBeLessThan(82);
    expect(ball.lastContact.slapSpeed).toBeGreaterThan(8);

    world.dispose();
  });

  it("samples the same moving palm at the same physics instant across display refresh rates", async () => {
    const contact = [];
    for(const hz of [120,30,60,144]){
      const w = await createRapierGoalkeeperWorld();
      try {
        const pointer=t=>({x:-.68+4.7*t,y:1.14+.46*t,z:3.15});
        w.setGloveTarget(pointer(0)); w.step(1/30);
        w.launchShot({origin:{x:.20,y:1.32,z:-.87},velocity:{x:0,y:0,z:28},radius:.11});
        for(let f=1;f<=hz;f++) {w.setGloveTarget(pointer(f/hz));w.step(1/hz);}
        const hit=w.getBallState().lastContact;
        expect(hit?.type).toBe("glove");
        contact.push([hit.gloveSpeed,hit.ballCenter.z,hit.normal.x,w.getBallState().position.x]);
      } finally { w.dispose(); }
    }
    for(const c of contact.slice(1))c.forEach((v,i)=>expect(v).toBeCloseTo(contact[0][i],4));
  });

  it("preserves a fast lateral follow-through when the edge contact lands one substep later", async () => {
    for (const direction of [-1, 1]) {
      const world = await createRapierGoalkeeperWorld();

      world.setSaveAssist({ enabled: false, margin: 0 });
      world.setGloveTarget({ x: -0.8 * direction, y: 1.25, z: 3.15 });
      world.step(1 / 30);
      world.launchShot({
        origin: { x: 0.2 * direction, y: 1.25, z: 2.72 },
        target: { x: 0.2 * direction, y: 1.25, z: 4.65 },
        velocity: { x: 0, y: 0, z: 24 },
        angularVelocity: { x: 0, y: 10, z: 0 },
        curveForce: { x: 0, y: 0, z: 0 },
        radius: 0.11,
      });
      world.setGloveTarget({ x: 0.65 * direction, y: 1.25, z: 3.15 });

      world.step(1 / 120);
      expect(world.getBallState().lastContact).toBeNull();

      world.step(1 / 120);
      const ball = world.getBallState();

      expect(ball.lastContact?.type).toBe("glove");
      expect(ball.lastContact?.part).toBe("little");
      expect(ball.lastContact.normal.x * direction).toBeLessThan(0);
      expect(ball.velocity.x * direction).toBeGreaterThan(3);

      world.dispose();
    }
  });

  it("can palm the ball upward when the glove rises into the shot", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0.22, y: 0.86, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0, y: 1.24, z: 2.55 },
      target: { x: 0, y: 1.24, z: 4.65 },
      velocity: { x: 0, y: 0, z: 25 },
      angularVelocity: { x: 0, y: 12, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });
    world.setGloveTarget({ x: 0.22, y: 1.45, z: 3.15 });

    for (let i = 0; i < 18; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.lastContact?.type).toBe("glove");
    expect(ball.outcome).toBe("deflected");
    expect(ball.velocity.y).toBeGreaterThan(3.5);
    expect(ball.velocity.z).toBeLessThan(2.5);
    expect(ball.velocity.z).toBeGreaterThan(-8);

    world.dispose();
  });

  it("counts a light glove brush as a goal when the whole ball still crosses the line", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0.74, y: 1.25, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0.38, y: 1.25, z: 2.7 },
      target: { x: 0.38, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 28 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    let gloveEventId = null;
    for (let i = 0; i < 28; i += 1) {
      world.step(1 / 120);
      const frame = world.getBallState();
      if (frame.lastContact?.type === "glove") gloveEventId = frame.lastContact.eventId;
    }
    const ball = world.getBallState();

    expect(gloveEventId).toBeTypeOf("number");
    expect(ball.outcome).toBe("goal");
    expect(ball.lastContact).toMatchObject({
      type: "net",
      sourceContactEventId: gloveEventId,
      reason: "deflection-crossed-goal-line",
    });

    world.dispose();
  });

  it("does not award a goal while any of the ball is still over the line", async () => {
    const w = await createRapierGoalkeeperWorld();
    try {
      const z = RAPIER_GOAL.netPlaneZ;
      w.launchShot({origin:{x:1.5,y:1,z:z-.025}, radius:.11, velocity:{x:0,y:0,z:.4}});
      w.ballBody.setGravityScale(0,true);
      for(let i=0;i<24;i++)w.step(1/120);
      expect(w.getBallState().position.z).toBeGreaterThan(z);
      expect(w.getBallState().live).toBe(true);
      for(let i=0;i<36;i++)w.step(1/120);
      expect(w.getBallState().outcome).toBe("goal");
    } finally {w.dispose();}
  });

  it("exposes the solved orientation to the ball mesh", async () => {
    const w=await createRapierGoalkeeperWorld();
    try {
      w.launchShot({origin:{x:1,y:2,z:0},velocity:{x:0,y:0,z:1},angularVelocity:{x:2,y:-7,z:4}});
      w.step(1/30);
      const expected=w.ballBody.rotation();
      expect(w.getBallState().rotation).toMatchObject({x:expected.x,y:expected.y,z:expected.z,w:expected.w});
    } finally {w.dispose();}
  });

  it("counts a stationary blocked ball as saved, but waits for a trickling deflection that might still score", async () => {
    for (const vz of [0,.14]) {
      const w = await createRapierGoalkeeperWorld();
      try {
        w.launchShot({origin:{x:1.5,y:.11,z:4.06},radius:.11,velocity:{x:0,y:0,z:vz},
          angularVelocity:{x:vz/.11,y:0,z:0}});
        w.outcome="deflected"; w.deflectionAge=0;
        w.lastContact={type:"keeper-body",eventId:1};
        for(let i=0;i<480;i++)w.step(1/120);
        expect(w.getBallState().outcome).toBe(vz ? "deflected" : "saved");
        for(let i=0;i<700 && w.getBallState().live;i++)w.step(1/120);
        expect(w.getBallState().outcome).toBe(vz ? "goal" : "saved");
      } finally {w.dispose();}
    }
  });

  it("registers the actual inside face of a post even when the rebound is clear of it by frame end", async () => {
    const w = await createRapierGoalkeeperWorld();
    try {
      w.launchShot({origin:{x:0,y:.115,z:-6.35}, radius:.11,
        velocity:{x:-7.2982733726,y:4.3303715327,z:22.1170347453},
        angularVelocity:{x:13.19,y:2.276,z:-1.463}});
      w.setGloveTarget({x:3,y:2,z:3.15});
      for(let i=0;i<180 && w.getBallState().live;i++)w.step(1/120);
      expect(w.getBallState().lastContact).toMatchObject({type:"frame",part:"left-post"});
      expect(w.getBallState().outcome).toBe("missed");
    } finally {w.dispose();}
  });

  it("does not credit a parry until the deflected ball is safely away from goal", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0.38, y: 1.25, z: 3.15 });
    world.step(1 / 30);
    world.launchShot({
      origin: { x: 0, y: 1.25, z: 2.7 },
      target: { x: 0, y: 1.25, z: 4.65 },
      velocity: { x: 0, y: 0, z: 28 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    world.step(1 / 120);
    const parry = world.getBallState();
    expect(parry.outcome).toBe("deflected");
    expect(parry.lastContact?.type).toBe("glove");
    expect(parry.velocity.z).toBeGreaterThan(0);

    for (let i = 0; i < 22; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.outcome).toBe("goal");
    expect(ball.lastContact).toMatchObject({
      type: "net",
      sourceContactEventId: parry.lastContact.eventId,
      reason: "deflection-crossed-goal-line",
    });
    expect(ball.live).toBe(false);

    for (let i = 0; i < 48; i += 1) {
      world.step(1 / 120);
    }
    const nettedGoal = world.getBallState();
    expect(nettedGoal.outcome).toBe("goal");
    expect(nettedGoal.netContact?.type).toBe("net");

    world.dispose();
  });

  it("uses compact glove colliders that match smaller glove visuals", async () => {
    const world = await createRapierGoalkeeperWorld();
    const gloves = world.getGloveState();
    const maxPartRadius = Math.max(...gloves.parts.map((part) => part.radius));

    expect(gloves.right.x - gloves.left.x).toBeLessThan(0.64);
    expect(maxPartRadius).toBeLessThanOrEqual(0.21);

    world.dispose();
  });

  it("classifies a missed ball as a goal and keeps net impact data", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 3.2, y: 2.6, z: 3.15 });
    world.launchShot({
      origin: { x: 0, y: 1.2, z: 3.55 },
      target: { x: 0, y: 1.2, z: 4.65 },
      velocity: { x: 0, y: 0, z: 24 },
      angularVelocity: { x: 0, y: 12, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 72; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.outcome).toBe("goal");
    expect(ball.lastContact?.type).toBe("net");
    expect(ball.lastContact?.eventId).toBeTypeOf("number");
    expect(ball.netContact).toMatchObject({
      type: "net",
      sourceContactEventId: ball.lastContact.eventId,
    });
    expect(ball.position.z).toBeLessThan(RAPIER_GOAL.backNetZ);
    expect(ball.velocity.z).toBeLessThanOrEqual(0);

    world.dispose();
  });

  it("keeps a near-post goal inside the net after side and rear net contact", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0, y: 2.8, z: 3.15 });
    world.launchShot({
      origin: { x: 3.35, y: 1.1, z: 3.55 },
      target: { x: 3.35, y: 1.1, z: 4.65 },
      velocity: { x: 0, y: 0, z: 24 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 120; i += 1) world.step(1 / 120);
    const ball = world.getBallState();

    expect(ball.outcome).toBe("goal");
    expect(ball.netContact?.type).toBe("net");
    expect(ball.netContact?.impactCount).toBe(1);
    expect(ball.position.z).toBeLessThanOrEqual(GOAL_CAGE_POINTS.rearBottomRight.z + ball.radius);
    expect(ball.position.z).toBeGreaterThanOrEqual(RAPIER_GOAL.netPlaneZ);
    expect(ball.velocity.z).toBeLessThanOrEqual(0);

    world.dispose();
  });

  it("gives way to an extreme top-corner penalty at the roof-rear seam but holds it", async () => {
    const world = await createRapierGoalkeeperWorld();
    const shot = createShot3DDirector({ seed: 15, difficulty: "extreme", keeperX: 0 }).currentShot;

    world.setGloveTarget({ x: 0, y: 3, z: 3.15 });
    world.launchShot(shot.ballPlan);

    let goalSeen = false;
    let maxRearPenetration = Number.NEGATIVE_INFINITY;
    let maxSidePenetration = Number.NEGATIVE_INFINITY;
    let maxRoofPenetration = Number.NEGATIVE_INFINITY;
    for (let frame = 0; frame < 180; frame += 1) {
      world.step(1 / 120);
      const ball = world.getBallState();
      if (ball.outcome === "goal") goalSeen = true;
      if (!goalSeen || !ball.position) continue;
      maxRearPenetration = Math.max(
        maxRearPenetration,
        ball.position.z + ball.radius - GOAL_CAGE_POINTS.rearBottomRight.z,
      );
      maxSidePenetration = Math.max(
        maxSidePenetration,
        Math.abs(ball.position.x) + ball.radius - getGoalSideHalfWidthAtZ(ball.position.z),
      );
      maxRoofPenetration = Math.max(
        maxRoofPenetration,
        ball.position.y + ball.radius - getGoalRoofHeightAtZ(ball.position.z),
      );
    }

    expect(goalSeen).toBe(true);
    expect(maxRearPenetration).toBeLessThanOrEqual(0.75);
    expect(maxSidePenetration).toBeLessThanOrEqual(0.75);
    expect(maxRoofPenetration).toBeLessThanOrEqual(0.75);

    world.dispose();
  });

  it("keeps a scored extreme penalty inside the goal mouth for the full replay hold", async () => {
    const world = await createRapierGoalkeeperWorld();
    const shot = createShot3DDirector({ seed: 27, difficulty: "extreme", keeperX: 0 }).currentShot;

    world.setGloveTarget({ x: 0, y: 3, z: 3.15 });
    world.launchShot(shot.ballPlan);

    let framesAfterGoal = 0;
    let minGoalZ = Number.POSITIVE_INFINITY;
    while (framesAfterGoal <= 130) {
      world.step(1 / 120);
      const ball = world.getBallState();
      if (ball.outcome !== "goal" || !ball.position) continue;
      framesAfterGoal += 1;
      minGoalZ = Math.min(minGoalZ, ball.position.z);
    }

    const ball = world.getBallState();
    expect(ball.outcome).toBe("goal");
    expect(minGoalZ).toBeGreaterThanOrEqual(RAPIER_GOAL.netPlaneZ + ball.radius - 0.02);

    world.dispose();
  });

  it("counts a ball skimming over the line along the floor", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0, y: 3, z: 3.15 });
    world.launchShot({
      origin: { x: 0, y: 0.11, z: 3.5 },
      target: { x: 0, y: 0.11, z: 4.65 },
      velocity: { x: 0, y: 0, z: 22 },
      angularVelocity: { x: 0, y: 10, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 30; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.outcome).toBe("goal");
    expect(ball.live).toBe(false);
    expect(ball.lastContact?.type).toBe("net");

    world.dispose();
  });

  it("marks direct post hits as frame contact misses instead of leaving the ball live", async () => {
    const world = await createRapierGoalkeeperWorld();

    world.setGloveTarget({ x: 0, y: 3, z: 3.15 });
    world.launchShot({
      origin: { x: -2.85, y: 1.25, z: 2.2 },
      target: { x: -3.72, y: 1.25, z: 4.65 },
      velocity: { x: -7.4, y: 0, z: 20.5 },
      angularVelocity: { x: 0, y: 16, z: 0 },
      curveForce: { x: 0, y: 0, z: 0 },
      radius: 0.11,
    });

    for (let i = 0; i < 22; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(ball.outcome).toBe("missed");
    expect(ball.live).toBe(false);
    expect(ball.lastContact?.type).toBe("frame");
    expect(ball.lastContact.part).toBe("left-post");
    expect(ball.lastContact.point.x).toBeLessThan(-3.6);
    expect(ball.lastContact.strength).toBeGreaterThan(20);
    expect(ball.velocity.z).toBeLessThan(0);

    world.dispose();
  });

  it("turns the rare frame-shot plan into a real Rapier post collision", async () => {
    const world = await createRapierGoalkeeperWorld();
    const shot = createShot3D({
      random: () => 0.5,
      elapsed: 20,
      shotId: 191,
      difficulty: "medium",
      easterEggRoll: 0,
    });

    world.setGloveTarget({ x: 0, y: 3, z: 3.15 });
    world.launchShot(shot.ballPlan);
    for (let i = 0; i < 96 && world.getBallState().live; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(shot.shotVariant).toBe("frame");
    expect(["left-post", "right-post"]).toContain(shot.easterEggPart);
    expect(ball.outcome).toBe("missed");
    expect(ball.lastContact?.type).toBe("frame");
    expect(ball.lastContact?.part).toBe(shot.easterEggPart);

    world.dispose();
  });

  it("lets the rare off-target plan fly past the goal without becoming a goal", async () => {
    const world = await createRapierGoalkeeperWorld();
    const shot = createShot3D({
      random: () => 0.5,
      elapsed: 20,
      shotId: 192,
      difficulty: "medium",
      easterEggRoll: 0.006,
    });

    world.setGloveTarget({ x: 0, y: 3, z: 3.15 });
    world.launchShot(shot.ballPlan);
    for (let i = 0; i < 96 && world.getBallState().live; i += 1) {
      world.step(1 / 120);
    }
    const ball = world.getBallState();

    expect(shot.shotVariant).toBe("wide");
    expect(ball.outcome).toBe("missed");
    expect(ball.lastContact?.type).toBe("wide");

    world.dispose();
  });

  it("keeps a ball that would only come straight back off the gloves", async () => {
    const meet = async (dx, dy, speed, swipe = 0) => {
      const world = await createRapierGoalkeeperWorld();
      world.setGloveTarget({ x: 2 - swipe * 0.2, y: 1.2, z: 3.15 });
      world.step(1 / 60);
      world.launchShot({ origin: { x: 2 + dx, y: 1.2 + dy, z: 3.15 - speed * 0.2 }, velocity: { x: 0, y: 0.98, z: speed }, radius: 0.11 });
      for (let i = 1; i <= 60 && !world.getBallState().lastContact; i++) {
        world.setGloveTarget({ x: 2 + Math.min(0.1, i / 120 - 0.2) * swipe, y: 1.2, z: 3.15 });
        world.step(1 / 120);
      }
      const type = world.getBallState().lastContact?.type;
      world.dispose();
      return type;
    };
    // Square behind it he holds on, also when he is a hand's width off.
    for (const dx of [-0.1, 0, 0.1]) for (const speed of [18, 24, 27]) expect(await meet(dx, 0.02, speed)).toBe("catch");
    // Off the fingertips, or swung at, a hard ball is still only parried.
    expect(await meet(0.34, 0, 25)).toBe("glove");
    expect(await meet(-0.34, 0, 25)).toBe("glove");
    expect(await meet(0, 0, 25, 24)).toBe("glove");
  });
});
