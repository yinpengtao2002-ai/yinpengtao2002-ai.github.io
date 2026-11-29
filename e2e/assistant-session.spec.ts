import { expect, test } from "@playwright/test";

test("the site assistant retries after an outage and continues a long conversation", async ({ page }) => {
  let calls = 0;
  const historySizes: number[] = [];
  await page.route("**/api/chat/", async (route) => {
    calls++;
    historySizes.push(route.request().postDataJSON().messages.length);
    if (calls === 1) return route.fulfill({ status: 503, body: "Unavailable" });
    return route.fulfill({
      contentType: "text/event-stream",
      body: `data: {"text":"在线回复 ${calls}"}\n\ndata: [DONE]\n\n`,
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "打开 Lucas AI 助手" }).click();
  const input = page.getByPlaceholder("输入消息...");
  const dialog = page.getByRole("dialog");
  for (let turn = 1; turn <= 14; turn++) {
    await input.fill(`介绍财务模型 ${turn}`);
    await page.getByRole("button", { name: "发送消息" }).click();
    if (turn === 1) {
      await expect(dialog.getByText(/当前助手暂时不可用/)).toBeVisible();
    } else {
      await expect(dialog.getByText(`在线回复 ${turn}`, { exact: true })).toBeVisible();
    }
  }
  expect(calls).toBe(14);
  expect(Math.max(...historySizes)).toBe(24);
});

for (const action of ["新对话", "换数据"]) {
  test(`财务助手在${action}后丢弃旧的分析计划`, async ({ page }) => {
    let releaseOldPlan!: () => void;
    const pendingPlan = new Promise<void>((resolve) => { releaseOldPlan = resolve; });
    let plans = 0;
    const explainedValues: number[] = [];
    await page.route("**/api/tools/finance-ai-assistant*", async (route) => {
      const body = route.request().postDataJSON();
      if (body.mode === "plan") {
        if (++plans === 1) await pendingPlan;
        return route.fulfill({ json: { modules: [{ type: "trend_chart", metric: "净收入" }] } });
      }
      const value = body.computedSummary.modules[0].result.points[0].value;
      explainedValues.push(value);
      return route.fulfill({ json: { message: `本月净收入为 ${value}` } });
    });
    await page.goto("/finance/finance-ai-assistant/");
    const upload = (name: string, netRevenue: number) => page.locator("input[type=file]").setInputFiles({
      name, mimeType: "text/csv", buffer: Buffer.from(`\uFEFF月份,国家,销量,净收入\n2026-01,中国,2,${netRevenue}`),
    });
    const input = page.locator("textarea");
    const ask = async () => {
      await input.fill("展示净收入趋势");
      await page.getByRole("button", { name: "发送问题" }).click();
    };
    await upload("A.csv", 111);
    await ask();
    await expect.poll(() => plans).toBe(1);
    await page.getByRole("button", { name: new RegExp(action) }).click();
    if (action === "换数据") await upload("B.csv", 999);
    await expect(input).toBeEnabled();
    releaseOldPlan();
    await ask();
    const expected = action === "换数据" ? 999 : 111;
    await expect(page.getByText(`本月净收入为 ${expected}`, { exact: true })).toBeVisible();
    expect(explainedValues).toEqual([expected]);
    await expect(page.locator(".finance-ai-message.is-user")).toHaveCount(1);
  });
}
