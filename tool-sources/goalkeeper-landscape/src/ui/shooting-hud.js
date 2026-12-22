import { countTrainingKicks } from "../game/shooting-training.js";

export function getShootingHudPlan(state) {
  const { taken, goals, total } = countTrainingKicks(state?.training);
  const current = Math.min(total, taken + (state?.message === "kick-goal" || state?.message === "kick-miss" ? 0 : 1));
  return {
    kickText: String(current) + "/" + String(total),
    goalsText: String(goals) + "/" + String(taken),
    progress: Math.round((taken / total) * 100),
    label: "第 " + String(current) + " 脚，共 " + String(total) + " 脚",
    pauseHint: "已踢 " + String(taken) + " 脚 · 进 " + String(goals) + " 球",
  };
}

export function getShootingResultPlan(state) {
  const { goals, saved, missed, total } = countTrainingKicks(state?.training);
  const grade = goals >= total * 0.9 ? "S" : goals >= total * 0.7 ? "A" : goals >= total * 0.4 ? "B" : "C";
  const verdict = {
    S: "几乎脚脚进，门将没什么办法",
    A: "脚法很稳，点球可以放心主罚",
    B: "有进有丢，角度和力量再稳一点",
    C: "先别急着打死角，把球踢准",
  }[grade];
  let coach = "找准绿色力量区，跑动中再按一次把握时机";
  if (saved > missed) coach = "被扑得多：方向再往边上拨，力量别太小";
  else if (missed > saved) coach = "打偏得多：方向别拨到底，力量别过绿色区";
  else if (grade === "S") coach = "换更高的难度再来一组";
  return {
    grade,
    reason: "射门训练完成",
    score: String(goals) + "/" + String(total),
    verdict,
    summary: "被扑 " + String(saved) + " 次，打偏 " + String(missed) + " 次",
    coach,
  };
}
