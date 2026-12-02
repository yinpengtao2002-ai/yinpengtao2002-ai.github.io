import { describe, expect, it } from "vitest";
import {
  createPenaltyShootout,
  recordOpponentPenalty,
  recordTeamPenalty,
} from "../src/game/penalty-shootout.js";

function playPair(shootout, opponentResult, teamResult) {
  return recordTeamPenalty(recordOpponentPenalty(shootout, opponentResult), teamResult);
}

describe("penalty shootout", () => {
  it("alternates a defended opponent kick with an automatically resolved team kick", () => {
    let shootout = createPenaltyShootout();

    expect(shootout.phase).toBe("defend");
    expect(shootout.round).toBe(1);

    shootout = recordOpponentPenalty(shootout, "goal");
    expect(shootout.opponentKicks).toEqual(["goal"]);
    expect(shootout.teamKicks).toEqual([]);
    expect(shootout.phase).toBe("team-kick");
    expect(shootout.ended).toBe(false);

    shootout = recordTeamPenalty(shootout, "miss");
    expect(shootout.teamKicks).toEqual(["miss"]);
    expect(shootout.phase).toBe("defend");
    expect(shootout.round).toBe(2);
  });

  it("ends regulation early when the trailing side cannot mathematically recover", () => {
    let shootout = createPenaltyShootout();

    for (let round = 0; round < 3; round += 1) {
      shootout = playPair(shootout, "goal", "miss");
    }
    expect(shootout.opponentGoals).toBe(3);
    expect(shootout.teamGoals).toBe(0);
    expect(shootout.ended).toBe(true);
    expect(shootout.winner).toBe("opponent");
    expect(shootout.endReason).toBe("unreachable");
  });

  it("enters sudden death when both teams remain level after five kicks", () => {
    let shootout = createPenaltyShootout();

    for (let round = 0; round < 5; round += 1) {
      shootout = playPair(shootout, round === 1 ? "miss" : "goal", round === 3 ? "miss" : "goal");
    }

    expect(shootout.opponentGoals).toBe(4);
    expect(shootout.teamGoals).toBe(4);
    expect(shootout.ended).toBe(false);
    expect(shootout.suddenDeath).toBe(true);
    expect(shootout.phase).toBe("defend");
    expect(shootout.round).toBe(6);
  });

  it.each([["goal","miss","opponent"],["miss","goal","team"]])(
    "keeps a deciding fifth pair in regulation (%s / %s)",
    (op, team, winner) => {
      let s = createPenaltyShootout();
      for (let i = 0; i < 4; i++) s = playPair(s, "goal", "goal");
      s = playPair(s, op, team);
      expect(s).toMatchObject({round: 5, ended: true, winner, endReason: "regulation", suddenDeath: false});
    },
  );

  it("waits for both sudden-death kicks before declaring a winner", () => {
    let shootout = createPenaltyShootout();
    for (let round = 0; round < 5; round += 1) shootout = playPair(shootout, "goal", "goal");

    shootout = recordOpponentPenalty(shootout, "miss");
    expect(shootout.ended).toBe(false);
    expect(shootout.phase).toBe("team-kick");

    shootout = recordTeamPenalty(shootout, "goal");
    expect(shootout.ended).toBe(true);
    expect(shootout.winner).toBe("team");
    expect(shootout.endReason).toBe("sudden-death");
    expect(shootout.round).toBe(6);
  });

  it("records the player's kick exactly once", () => {
    const waiting = recordOpponentPenalty(createPenaltyShootout(), "miss");
    const goal = recordTeamPenalty(waiting, "goal");
    const miss = recordTeamPenalty(waiting, "miss");
    expect(recordTeamPenalty(goal,"miss")).toBe(goal);

    expect(goal.teamKicks).toEqual(["goal"]);
    expect(goal.lastEvent).toEqual({ side: "team", result: "goal", round: 1 });
    expect(miss.teamKicks).toEqual(["miss"]);
    expect(miss.lastEvent).toEqual({ side: "team", result: "miss", round: 1 });
  });
});
