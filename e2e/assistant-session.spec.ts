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
