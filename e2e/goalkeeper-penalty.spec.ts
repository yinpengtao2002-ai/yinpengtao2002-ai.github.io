import { expect, test, type Page } from "@playwright/test";

// Without a graphics card a replay can outlast the whole test, so skip it the
// way a player does.
async function skipReplay(page: Page) {
  const stage = page.locator("#stage");
  await expect(stage).toHaveAttribute("data-replay", "playing", {
    timeout: 40_000,
  });
  await page.keyboard.press("Space");
  await expect(stage).toHaveAttribute("data-replay", "idle");
}

test("goalkeeper alternates defending and a player-controlled penalty without double scoring", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/tools/goalkeeper-landscape/");
  await page.waitForFunction(
    () => Reflect.get(window, "goalkeeperBootStatus") === "started",
  );
  await page.locator(".mode-button[data-mode=penalty]").click();
  await page.locator("#startButton").click();
  await page.evaluate(() =>
    Reflect.get(window, "goalkeeperRuntime").forceSave(),
  );
  const stage = page.locator("#stage");
  await skipReplay(page);
  await expect(stage).toHaveAttribute("data-player-kick", "aim", {
    timeout: 30_000,
  });
  await page.locator("#pauseButton").click();
  await page.mouse.click(695, 175);
  await expect(stage).toHaveAttribute("data-player-kick", "aim");
  await page.locator("#pauseResumeButton").click();
  await page.keyboard.down("Space");
  await page.waitForTimeout(500);
  await page.keyboard.up("Space");
  await expect(stage).toHaveAttribute("data-player-kick", "result", {
    timeout: 30_000,
  });
  const score = await page.evaluate(
    () => Reflect.get(window, "goalkeeperRuntime").getState().shootout,
  );
  expect(score.teamKicks).toHaveLength(1);
  expect(score.teamGoals).toBe(score.teamKicks[0] === "goal" ? 1 : 0);
  expect(score.opponentKicks).toHaveLength(1);
  await skipReplay(page);
  await expect(stage).toHaveAttribute("data-player-kick", "", {
    timeout: 30_000,
  });
  await expect(stage).toHaveAttribute("data-penalty-phase", "defend");
  await expect(stage).toHaveAttribute("data-penalty-round", "2");
});

test("goalkeeper opens on a hard shoot-out and offers a counted shooting practice", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/tools/goalkeeper-landscape/");
  await page.waitForFunction(
    () => Reflect.get(window, "goalkeeperBootStatus") === "started",
  );
  const stage = page.locator("#stage");
  await expect(stage).toHaveAttribute("data-mode", "penalty");
  await expect(stage).toHaveAttribute("data-difficulty", "hard");
  await page.locator(".mode-button[data-mode=shooting]").click();
  await expect(page.locator("#startTitle")).toHaveText("射门训练");
  await expect(page.locator("#saveAssistSwitch")).toBeHidden();
  await page.locator(".difficulty-button[data-difficulty=insane]").click();
  await page.locator("#startButton").click();
  await expect(stage).toHaveAttribute("data-player-kick", "aim", {
    timeout: 30_000,
  });
  await page.keyboard.down("Space");
  await page.waitForTimeout(500);
  await page.keyboard.up("Space");
  await expect(stage).toHaveAttribute("data-player-kick", "result", {
    timeout: 30_000,
  });
  await expect(page.locator("#concededValue")).toHaveText(/^[01]\/1$/);
  await expect(page.locator("#timeValue")).toHaveText("2/10", {
    timeout: 15_000,
  });
});
