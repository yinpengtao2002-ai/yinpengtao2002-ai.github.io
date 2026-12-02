import { expect, test } from "@playwright/test";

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
  await expect(stage).toHaveAttribute("data-player-kick", "aim", {
    timeout: 60_000,
  });
  await page.locator("#pauseButton").click();
  await page.mouse.click(695, 175);
  await expect(stage).toHaveAttribute("data-player-kick", "aim");
  await page.locator("#pauseResumeButton").click();
  await page.mouse.move(445, 175);
  await page.mouse.down();
  await page.mouse.move(695, 175, { steps: 4 });
  await page.mouse.up(); // Outside the right post; the release position must win.
  await expect(stage).toHaveAttribute("data-player-kick", "result", {
    timeout: 30_000,
  });
  const score = await page.evaluate(
    () => Reflect.get(window, "goalkeeperRuntime").getState().shootout,
  );
  expect(score.teamKicks).toEqual(["miss"]);
  expect(score.opponentKicks).toHaveLength(1);
  await expect(stage).toHaveAttribute("data-player-kick", "");
  await expect(stage).toHaveAttribute("data-penalty-phase", "defend");
  await expect(stage).toHaveAttribute("data-penalty-round", "2");
});
