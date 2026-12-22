import { expect, test } from "@playwright/test";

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
