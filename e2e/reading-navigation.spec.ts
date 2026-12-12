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

test.describe("static directory without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("tools, every article and the category links are readable without scripts", async ({ page }) => {
    await page.goto("/thinking-lab/");
    await expect(page.getByRole("heading", { name: "工具与思考" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "快捷工具" }).getByRole("link")).toHaveCount(3);
    const reading = page.getByRole("region", { name: "思考内容" });
    const categories = await reading.getByRole("article").locator(".thinking-article-type").allTextContents();
    if (!categories.length) await expect(reading.getByText("暂无已发布文章。")).toBeVisible();
    for (const category of new Set(categories)) {
      await expect(reading.getByRole("link", { name: new RegExp(`^${category}`) }))
        .toHaveAttribute("href", `/thinking-lab/?category=${encodeURIComponent(category)}`);
    }
  });
});

test("category links filter the static directory without moving the page", async ({ page }) => {
  await page.addInitScript(() => {
    const shifts: number[] = [];
    (window as unknown as { __layoutShifts: number[] }).__layoutShifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) shifts.push((entry as PerformanceEntry & { value: number }).value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/thinking-lab/");
  const reading = page.getByRole("region", { name: "思考内容" });
  const articles = reading.getByRole("article");
  const categories = await articles.locator(".thinking-article-type").allTextContents();
  test.skip(!categories.length, "当前没有已发布文章");

  for (const category of new Set(categories)) {
    await page.goto(`/thinking-lab/?category=${encodeURIComponent(category)}`);
    await page.waitForLoadState("networkidle");
    await expect(reading.getByRole("link", { name: new RegExp(`^${category}`) })).toHaveAttribute("aria-current", "page");
    await expect(articles).toHaveCount(categories.filter((value) => value === category).length);
    for (const article of await articles.all()) await expect(article).toContainText(category);
    const shift = await page.evaluate(() => (window as unknown as { __layoutShifts: number[] }).__layoutShifts.reduce((sum, value) => sum + value, 0));
    expect(shift).toBe(0);
  }

  await page.goto(`/thinking-lab/?category=${encodeURIComponent("工具")}`);
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".thinking-main-grid > *").first()).toHaveClass(/thinking-tools-panel/);
  await expect(articles).toHaveCount(categories.length);

  await reading.getByRole("link", { name: new RegExp(`^${categories[0]}`) }).click();
  await expect(page).toHaveURL(new RegExp(`category=${encodeURIComponent(categories[0])}`));
  await expect(articles).toHaveCount(categories.filter((value) => value === categories[0]).length);
});

test("a shared section opens at its heading", async ({ page }) => {
  await page.goto("/thinking-lab/");
  const articleUrls = await page.getByRole("region", { name: "思考内容" })
    .getByRole("article").getByRole("link")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  const sections = page.getByRole("navigation", { name: "文章目录" }).locator('a[href^="#section-"]');
  let hasHeadings = false;
  for (const url of articleUrls) {
    await page.goto(url);
    if (await page.locator('[id^="section-"]').count() > 1) {
      hasHeadings = true;
      break;
    }
  }
  test.skip(!hasHeadings, "当前发布目录没有包含多个章节的文章");
  const tocLink = sections.last();
  await expect(tocLink).toBeAttached();
  const fragment = await tocLink.getAttribute("href");
  expect(fragment).toMatch(/^#section-\d+$/);
  const direct = await page.context().newPage();
  await direct.goto(new URL(fragment!, page.url()).href);
  await direct.waitForLoadState("networkidle");
  await expect(direct.locator(fragment!)).toBeInViewport();
});

test("missing articles return HTTP 404", async ({ request }) => {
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
