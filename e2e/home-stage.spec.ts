import { expect, test, type Page } from "@playwright/test";

// 测试用的浏览器没有显卡加速，默认会走录好的动画，所以这里指定实时 3D
async function openStage(page: Page) {
  await page.goto("/?stage=3d");
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "on", { timeout: 20_000 });
}

test("homepage navigation opens the pages, scrolls to the contacts, and every work opens its own page", async ({ page }) => {
  await openStage(page);
  const nav = page.getByRole("navigation", { name: "首页导航" });
  for (const [label, path] of [["财务模型", "finance"], ["工具与思考", "thinking-lab"]]) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${path}/$`));
    await expect(page.getByRole("heading", { level: 1, name: label, exact: true })).toBeVisible();
    await openStage(page);
  }
  await nav.getByRole("link", { name: "联系我", exact: true }).click();
  await expect(page.getByRole("heading", { name: "联系我", exact: true })).toBeInViewport({ timeout: 10_000 });
  for (const [name, href] of [["打开工具", "/charts/"], ["全部文章", "/thinking-lab/#articles"], ["全部模型", "/finance/"]]) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  }
});

test("the opening screen says there is more below and takes you there", async ({ page }) => {
  await openStage(page);
  const hint = page.getByRole("link", { name: "往下滑，积木会动" });
  await expect(hint).toBeInViewport({ ratio: 1 });
  // 按钮一直在轻轻动，不等它停
  await hint.click({ force: true });
  await expect(page.getByRole("heading", { name: "BC 经济性分析", exact: true })).toBeInViewport({ timeout: 10_000 });
  await expect(page.locator("#home")).toHaveCSS("opacity", "0");
});

test("leaving the homepage and coming back starts the stage once", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openStage(page);
  await page.getByRole("link", { name: "全部模型", exact: true }).click();
  await expect(page).toHaveURL(/\/finance\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/stage=3d/);
  await expect(page.locator("[data-stage]")).toHaveAttribute("data-stage", "on", { timeout: 20_000 });
  await expect(page.locator("[data-stage-canvas] canvas")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("losing the graphics context shows the still picture, then rebuilds the stage", async ({ page }) => {
  // 测试机没有显卡，跑不动会先换成录好的动画。页面在后台时不判断快慢，借这一点让 3D 留着
  await page.addInitScript(() => Object.defineProperty(document, "hidden", { get: () => true }));
  await openStage(page);
  const stage = page.locator("[data-stage-canvas]").locator("..");
  const poster = page.locator("#home picture");
  await expect(poster).toHaveCSS("opacity", "0");
  await page.locator("[data-stage-canvas] canvas").evaluate((canvas: HTMLCanvasElement) => {
    canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  });
  await expect(stage).not.toHaveAttribute("data-stage", "on");
  await expect(poster).not.toHaveCSS("opacity", "0");
  await expect(stage).toHaveAttribute("data-stage", "on", { timeout: 20_000 });
});

test("without graphics acceleration the homepage does not run live 3D", async ({ page }) => {
  const scripts: string[] = [];
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : Reflect.apply(original, this, [type, ...rest]);
    } as typeof original;
  });
  page.on("pageerror", (error) => scripts.push(error.message));
  await page.goto("/");
  const stage = page.locator("[data-stage-canvas]").locator("..");
  // 有 H.264 的浏览器放动画，没有的（比如 Playwright 自带的）留在静态画面
  const film = await page.evaluate(() => document.createElement("video").canPlayType('video/mp4; codecs="avc1.640020"') !== "");
  await expect(stage).toHaveAttribute("data-stage", film ? "on" : "failed", { timeout: 20_000 });
  await expect(page.locator("[data-stage-canvas] canvas")).toHaveCount(0);
  const notice = page.getByRole("complementary", { name: "画面说明" });
  await expect(notice).toContainText("没开显卡加速");
  await notice.getByRole("button", { name: "怎么打开" }).click();
  await expect(notice).toContainText("重启浏览器");
  await notice.getByRole("button", { name: "关闭提示" }).click();
  await expect(notice).toHaveCount(0);
  if (film) await expect(page.locator("[data-stage-canvas] video").first()).toHaveCSS("opacity", "1");
  else await expect(page.locator("#home picture")).toHaveCSS("opacity", "1");
  expect(scripts).toEqual([]);
});

test("with graphics acceleration there is no notice", async ({ page }) => {
  await openStage(page);
  await expect(page.locator("[data-stage-notice]")).toHaveCount(0);
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("homepage text and links are readable", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Lucas Yin");
    await expect(page.getByRole("heading", { name: "单车归因" })).toBeVisible();
    await expect(page.locator("#home picture")).toHaveCSS("opacity", "1");
    await expect(page.getByRole("link", { name: "全部文章", exact: true })).toBeVisible();
  });
});
