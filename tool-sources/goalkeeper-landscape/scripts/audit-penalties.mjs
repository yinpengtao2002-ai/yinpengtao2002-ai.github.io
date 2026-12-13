// Balance audit for the player's penalties against the AI keeper.
// usage: node scripts/audit-penalties.mjs [count=200] [seed=7127371]
import { chooseAiDive, makeRandom, playerStrike, KEEPER_Z, SPOT } from "../src/game/penalty-kick.js";
import { createRapierGoalkeeperWorld } from "../src/physics/rapier-world.js";

const count = Number(process.argv[2] ?? 200);
const seed = Number(process.argv[3] ?? 7127371);
const random = makeRandom(seed);

const buckets = new Map();
function bucket(name) {
  if (!buckets.has(name)) buckets.set(name, { goal: 0, saved: 0, missed: 0 });
  return buckets.get(name);
}

for (let i = 0; i < count; i++) {
  const aim = { yaw: (random() - 0.5) * 1.8, loft: random() };
  const power = random();
  const timing = random() < 0.5 ? (random() - 0.5) * 0.08 : random() < 0.5 ? null : (random() - 0.5) * 0.5;
  const strike = playerStrike(aim, power, timing, random);
  const difficulty = random() < 0.5 ? "hard" : "extreme";
  const dive = chooseAiDive(strike, difficulty, random);
  const world = await createRapierGoalkeeperWorld();
  world.setPenaltyKeeper({ x0: 0, z0: KEEPER_Z });
  world.drivePenaltyDive(dive.target, dive.delay, { arrival: dive.arrival });
  world.launchShot(strike.strike);
  let outcome = "live";
  for (let step = 0; step < 900; step++) {
    world.step(1 / 120);
    outcome = world.getBallState().outcome;
    if (["goal", "saved", "missed"].includes(outcome)) break;
  }
  world.dispose();
  if (!["goal", "saved", "missed"].includes(outcome)) outcome = "missed";
  const powerBand = power < 0.35 ? "power<0.35" : power <= 0.82 ? "power sweet" : "power over";
  const placement = Math.abs(strike.intent.x) > 2.4 ? "corner aim" : "central aim";
  for (const key of ["all", powerBand, placement, dive.guessRight ? "keeper read it" : "keeper guessed wrong"]) bucket(key)[outcome]++;
  void SPOT;
}

for (const [name, b] of buckets) {
  const total = b.goal + b.saved + b.missed;
  const pct = (n) => ((100 * n) / total).toFixed(0).padStart(3) + "%";
  console.log(name.padEnd(22), "n=" + String(total).padStart(4), "goal", pct(b.goal), "saved", pct(b.saved), "missed", pct(b.missed));
}
