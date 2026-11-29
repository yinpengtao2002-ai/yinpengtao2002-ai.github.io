import { expect, test } from "@playwright/test";

test("a partial chat reply stays readable and can be retried without resending its text", async ({ page }) => {
  const requests: Array<Array<{ role: string; content: string }>> = [];
  await page.route("**/api/chat/", async (route) => {
    requests.push(route.request().postDataJSON().messages);
    const responses = [
      'data: {"text":"第一段，未结束"}\n\ndata: {"error":"连接中断"}\n\ndata: [DONE]\n\n',
      'data: {"text":"重新生成后的完整回答"}\n\ndata: [DONE]\n\n',
      'data: {"text":"第二个问题的半段"}\n\n',
      'data: {"text":"继续对话成功"}\n\ndata: [DONE]\n\n',
    ];
    await route.fulfill({ contentType: "text/event-stream", body: responses[requests.length - 1] });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "打开 Lucas AI 助手" }).click();
  const dialog = page.getByRole("dialog");
  const ask = async (text: string) => {
    await dialog.getByPlaceholder("输入消息...").fill(text);
    await dialog.getByRole("button", { name: "发送消息" }).click();
  };
  await ask("模型如何使用？");
  await expect(dialog.getByText("第一段，未结束", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "重新生成" }).click();
  await expect(dialog.getByText("重新生成后的完整回答", { exact: true })).toBeVisible();
  expect(requests[1]).toEqual(requests[0]);
  await ask("接下来呢？");
  await expect(dialog.getByRole("button", { name: "重新生成" })).toBeVisible();
  await ask("我想换一个话题");
  await expect(dialog.getByText("继续对话成功", { exact: true })).toBeVisible();
  expect(requests[3].map((message) => message.content)).not.toContain("第二个问题的半段");
});

for (const action of ["清空", "示例内容"]) {
  test(`单词卡生成期间选择${action}会取消请求并丢弃晚到结果`, async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.fetch.bind(window);
      window.fetch = (input, init) => {
        if (String(input) !== "/api/tools/study-cards") return original(input, init);
        return new Promise<Response>((resolve) => {
          // Match a response whose JSON parsing already started when the user changed decks.
          const result = Response.json({ cards: [{ word: "obsolete-word" }], summary: "过期结果", mode: "word-list" });
          Object.assign(window, { finishDeckRequest: () => { resolve(result); return init?.signal?.aborted; } });
        });
      };
    });
    await page.goto("/tools/study-cards/");
    const source = page.getByLabel("输入英文文章或逐行单词/短语");
    await source.fill("orange\napple\nbanana");
    await page.getByRole("button", { name: "生成背单词卡" }).click();
    await expect(page.getByRole("progressbar")).toBeVisible();
    await page.getByRole("button", { name: action, exact: true }).click();
    const aborted = await page.evaluate(async () => {
      const result = (window as Window & { finishDeckRequest?: () => boolean }).finishDeckRequest?.();
      await new Promise(requestAnimationFrame);
      return result;
    });
    expect(aborted).toBe(true);
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "obsolete-word" })).toHaveCount(0);
    if (action === "清空") await expect(source).toHaveValue("");
    else await expect(page.getByRole("heading", { name: "ubiquitous" })).toBeVisible();
  });
}
