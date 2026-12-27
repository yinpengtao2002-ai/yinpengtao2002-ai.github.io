import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("the password for the subtitle tool is mentioned before opening it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("listitem").filter({ hasText: "字幕工作台" })).toContainText("需工作区密码");
  await page.goto("/thinking-lab/");
  await page.getByRole("link", { name: "字幕工作台" }).tap();
  await expect(page.getByText("需要密码。")).toBeVisible();
});

test("a shared section opens at its heading", async ({ page }) => {
  await page.goto("/thinking-lab/");
  const articleUrls = await page.getByRole("region", { name: "文章" }).locator("li > a")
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
