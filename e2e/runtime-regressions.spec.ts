import { expect, test } from "@playwright/test";

test("goalkeeper starts when opened from the thinking lab", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto("/thinking-lab/");
  await page.locator('li > a[href="/tools/goalkeeper-landscape/"]').click();
  await page.waitForURL("**/tools/goalkeeper-landscape/");
  await expect.poll(
    () => page.evaluate(() => Boolean(Reflect.get(window, "goalkeeperRuntime"))),
    { timeout: 30_000 },
  ).toBe(true);
  await expect(page.locator("canvas").first()).toBeVisible();
  expect(errors).toEqual([]);
});

for (const { href, heading } of [
  { href: "/checkmi/", heading: "BC 经济性分析" },
  { href: "/design/", heading: "部门预算看板" },
  { href: "/charts/", heading: "图表工坊 V1.1" },
]) {
  test(`standalone model ${href} opens from the model library`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const early: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === href) early.push(request.resourceType());
    });

    await page.goto("/finance/");
    await expect(page.getByRole("listitem")).toHaveCount(4);
    await page.waitForLoadState("networkidle");
    expect(early, "the library must not prefetch the standalone document").toEqual([]);

    // 第一下换到它，第二下打开
    const name = page.locator(`li > a[href="${href}"]`);
    await name.click();
    await expect(name).toHaveAttribute("aria-current", "true");
    await name.click();
    await page.waitForURL(`**${href}`);
    await expect(page).toHaveTitle(heading);
    await expect(page.locator("body")).toContainText(/示例数据|模拟数据/);
    expect(errors).toEqual([]);
  });
}

test("unit attribution renders its sample chart from the model library", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/finance/");
  await page.locator('li > a[href="/finance/margin-analysis/"]').click();
  await page.waitForURL("**/finance/margin-analysis/");
  await expect(page.frameLocator("iframe").locator("#chart .total").first()).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

test("retired finance models send old links to the model library", async ({ request }) => {
  for (const path of [
    "/finance/business-analysis/", "/finance/monthly-trend/", "/finance/profit-structure/", "/finance/sensitivity-analysis/",
    "/finance/finance-ai-assistant/", "/finance/finance-ai-assistant/demo/", "/tools/finance-ai-assistant/",
  ]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(new URL(response.url()).pathname, path).toBe("/finance/");
  }
});

test("the retired word cards send old links to tools and thinking", async ({ request }) => {
  const response = await request.get("/tools/study-cards/");
  expect(response.status()).toBe(200);
  expect(new URL(response.url()).pathname).toBe("/thinking-lab/");
});

test("retired pages are gone", async ({ request }) => {
  for (const path of ["/Lucas/", "/finance/chart-candidates-demo/", "/api/lucas/stock-decision/", "/api/private-tool-access/", "/api/tools/finance-ai-assistant/", "/api/tools/study-cards/"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});
