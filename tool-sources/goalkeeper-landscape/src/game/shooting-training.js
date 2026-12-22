// Shooting practice: a fixed set of the player's own penalties against the AI
// keeper, with nothing to defend in between.

export const SHOOTING_KICKS = 10;

export function createShootingTraining() {
  return { total: SHOOTING_KICKS, kicks: [] };
}

// Outcomes: "goal", "save" (the keeper got it) or "miss" (wide, over, frame).
export function recordTrainingKick(training, outcome) {
  if (!training || training.kicks.length >= training.total) return training;
  return { ...training, kicks: [...training.kicks, ["goal", "save"].includes(outcome) ? outcome : "miss"] };
}

export function countTrainingKicks(training) {
  const kicks = training?.kicks || [];
  const goals = kicks.filter((kick) => kick === "goal").length;
  const saved = kicks.filter((kick) => kick === "save").length;
  return { taken: kicks.length, goals, saved, missed: kicks.length - goals - saved, total: training?.total || SHOOTING_KICKS };
}

export function isTrainingComplete(training) {
  return Boolean(training) && training.kicks.length >= training.total;
}
