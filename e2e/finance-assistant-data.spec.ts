import { expect, test } from "@playwright/test";

test("finance requests omit local upload messages, unused headers and chart payloads", async ({ page }) => {
  const requests: Record<string, unknown>[] = [];
  await page.route("**/api/tools/finance-ai-assistant*", async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const payload = body.mode === "plan"
      ? { modules: [{ type: "trend_chart", metric: "净收入" }] }
      : { message: "解读完成" };
    await route.fulfill({ json: payload });
  });
  await page.goto("/finance/finance-ai-assistant/");
  await page.locator("input[type=file]").setInputFiles({
    name: "绝密项目名称.csv", mimeType: "text/csv",
    buffer: Buffer.from("\uFEFF月份,客户,销量,净收入,内部备注专栏\n2026-03,内部客户甲,5,120,私有备注"),
  });
  await expect(page.getByText(/已读取「绝密项目名称/)).toBeVisible();
  await page.locator("textarea").fill("净收入趋势");
  await page.getByRole("button", { name: "发送问题" }).click();
  await expect(page.getByText("解读完成", { exact: true })).toBeVisible();
  expect(requests.map((body) => body.mode)).toEqual(["plan", "explain"]);
  const payloads = JSON.stringify(requests);
  for (const local of ["绝密项目名称", "内部备注专栏", "私有备注", "内部客户甲", "chartSpec", "plotly"]) {
    expect(payloads).not.toContain(local);
  }
  expect(requests[1]).toMatchObject({ computedSummary: { modules: [{ result: { points: [{ value: 120 }] } }] } });
  await expect(page.getByText(/发送问题时.*模型服务/).last()).toBeVisible();
});

test("a missing calendar month leaves ranking and multi-metric detail changes unavailable", async ({ page }) => {
  await page.route("**/api/tools/finance-ai-assistant*", async (route) => {
    const body = route.request().postDataJSON();
    await route.fulfill({ json: body.mode === "plan" ? { modules: [
      { type: "detail_table", metrics: ["销量", "净收入"], dimension: "国家", period: "2026-03", comparison: "mom" },
      { type: "bar_rank", metric: "净收入", dimension: "国家", period: "2026-03", comparison: "mom", sort: "change_desc" },
    ] } : { message: "解读完成" } });
  });
  await page.goto("/finance/finance-ai-assistant/");
  await page.locator("input[type=file]").setInputFiles({
    name: "样例.csv", mimeType: "text/csv",
    buffer: Buffer.from("\uFEFF月份,国家,销量,净收入\n2026-01,甲,1,100\n2026-03,甲,2,120"),
  });
  await page.locator("textarea").fill("3月各国销量和净收入环比");
  await page.getByRole("button", { name: "发送问题" }).click();
  await expect(page.getByText("解读完成", { exact: true })).toBeVisible();
  const table = page.locator(".finance-ai-message table").first();
  const revenue = table.getByRole("row").filter({ hasText: "净收入" }).last();
  await expect(revenue).toContainText("120");
  await expect(revenue).not.toContainText("20%");
  await expect(revenue).not.toContainText("100");
  await expect(page.getByText(/缺少.*2月.*无法计算环比/).first()).toBeVisible();
});
