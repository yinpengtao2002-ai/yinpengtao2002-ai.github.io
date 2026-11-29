import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("home tools link lands on the visible tools list and states subtitle access", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('a[href*="/tools/subtitle-workbench"]').first()).toContainText("需工作区密码");
  await page.getByRole("link", { name: "查看全部 工具", exact: true }).first().click();
  const tools = page.getByRole("complementary", { name: "快捷工具" });
  await expect(tools.getByRole("link")).toHaveCount(3);
  for (const link of await tools.getByRole("link").all()) {
    await expect(link).toBeInViewport({ ratio: 0.9 });
  }
  await expect(tools.getByRole("link", { name: /字幕/ })).toContainText("需工作区密码");
});

test.describe("server-rendered directory", () => {
  test.use({ javaScriptEnabled: false });

  test("tools and articles are readable and categories navigate without scripts", async ({ page }) => {
    await page.goto("/thinking-lab/");
    await expect(page.getByRole("heading", { name: "工具与思考" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "快捷工具" }).getByRole("link")).toHaveCount(3);
    const reading = page.getByRole("region", { name: "思考内容" });
    const fullCount = await reading.getByRole("article").count();
    expect(fullCount).toBeGreaterThan(0);
    await reading.getByRole("link", { name: /^AI创作/ }).click();
    await expect(reading.getByRole("link", { name: /^AI创作/ })).toHaveAttribute("aria-current", "page");
    const articles = reading.getByRole("article");
    expect(await articles.count()).toBeGreaterThan(0);
    expect(await articles.count()).toBeLessThan(fullCount);
    for (const article of await articles.all()) await expect(article).toContainText("AI创作");
  });
});

test("a shared section opens at its heading and missing articles return HTTP 404", async ({ page, request }) => {
  await page.goto("/thinking-lab/");
  const articleUrls = await page.getByRole("region", { name: "思考内容" })
    .getByRole("article").getByRole("link")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  const sections = page.getByRole("navigation", { name: "文章目录" }).locator('a[href^="#section-"]');
  for (const url of articleUrls) {
    await page.goto(url);
    if (await sections.count() > 1) break;
  }
  const tocLink = sections.last();
  await expect(tocLink).toBeAttached();
  const fragment = await tocLink.getAttribute("href");
  expect(fragment).toMatch(/^#section-\d+$/);
  const direct = await page.context().newPage();
  await direct.goto(new URL(fragment!, page.url()).href);
  await direct.waitForLoadState("networkidle");
  await expect(direct.locator(fragment!)).toBeInViewport();
  const missing = await request.get("/thinking-lab/unpublished-review-example/");
  expect(missing.status()).toBe(404);
  expect(await missing.text()).toContain("/thinking-lab");
});

test("collapsed budget controls leave the tab order and restore focus", async ({ page }) => {
  await page.goto("/finance/business-analysis/");
  const expand = page.getByRole("button", { name: "展开控制台" });
  await expect(expand).toBeVisible();
  await page.getByRole("button", { name: "返回上一页" }).focus();
  await page.keyboard.press("Tab");
  await expect(expand).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "收起控制台" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(expand).toBeFocused();
  await expect(page.getByRole("button", { name: "Excel 模板" })).toHaveCount(0);
});
