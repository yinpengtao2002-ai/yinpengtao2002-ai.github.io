import { expect, test, type Page } from "@playwright/test";

async function openStage(page: Page) {
  await page.goto("/");
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "on", { timeout: 20_000 });
}

test("homepage navigation reaches each part and every work opens its own page", async ({ page }) => {
  await openStage(page);
  const nav = page.getByRole("navigation", { name: "首页导航" });
  for (const [label, heading] of [["AI 探索", "守门小游戏"], ["联系我", "联系我"], ["财务模型", "BC 经济性分析"]]) {
    await nav.getByRole("link", { name: label }).click();
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeInViewport({ timeout: 10_000 });
  }
  for (const [name, href] of [["打开工具", "/charts/"], ["全部文章", "/thinking-lab/"], ["全部模型", "/finance/"]]) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  }
});

test("leaving the homepage and coming back starts the stage once", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openStage(page);
  await page.getByRole("link", { name: "全部模型", exact: true }).click();
  await expect(page).toHaveURL(/\/finance\/$/);
  await page.goBack();
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "on", { timeout: 20_000 });
  await expect(page.locator("[data-stage-canvas] canvas")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("homepage text and links are readable", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Lucas Yin");
    await expect(page.getByRole("heading", { name: "单车归因" })).toBeVisible();
    await expect(page.getByRole("link", { name: "全部文章", exact: true })).toBeVisible();
  });
});
