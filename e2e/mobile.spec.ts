import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("the phone navigation keeps every page in reach and marks the current one", async ({ page }) => {
  for (const [path, label] of [["/finance/", "财务模型"], ["/thinking-lab/", "工具与思考"]]) {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 640 });
      await page.goto(path);
      const nav = page.getByRole("navigation", { name: "网站导航" });
      for (const link of await nav.getByRole("link").all()) await expect(link).toBeInViewport({ ratio: 1 });
      await expect(nav.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    }
  }
});

test("mobile production routes do not overflow or log console errors", async ({ page }) => {
  const routes = [
    "/",
    "/finance/",
    "/thinking-lab/",
    "/finance/margin-analysis/",
  ];

  for (const route of routes) {
    const consoleErrors: string[] = [];
    const recordConsoleError = (message: { text: () => string }) => {
      consoleErrors.push(message.text());
    };
    page.on("console", (message) => {
      if (message.type() === "error") recordConsoleError(message);
    });

    await page.goto(route);
    await page.waitForLoadState("networkidle");

    const viewport = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.innerWidth + 1);
    expect(consoleErrors, `${route} emitted console errors`).toEqual([]);

    page.removeAllListeners("console");
  }
});

test("the phone homepage fits narrow screens, moves before 3D arrives and has no assistant button", async ({ page, request }) => {
  // 3D 脚本拦住不放，看到的就是它下载完之前的样子
  const html = await (await request.get("/")).text();
  const preloads = [...html.matchAll(/<link rel="preload"[^>]*href="([^"]+\.js)"/g)].map((match) => match[1]);
  const bodies = await Promise.all(preloads.map(async (href) => (await request.get(href)).text()));
  const engine = preloads.filter((_, i) => bodies[i].includes("WebGLRenderer"));
  expect(engine, "the 3D script should be preloaded from the HTML").not.toEqual([]);
  await page.route((url) => engine.includes(url.pathname), (route) => route.abort());

  for (const width of [320, 360, 412]) {
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px wide`).toBeLessThanOrEqual(0);
    await expect(page.getByRole("navigation", { name: "首页导航" }).getByRole("link", { name: "联系我" })).toBeInViewport({ ratio: 1 });
  }
  const ball = page.locator("[data-stage-ball]");
  const before = await ball.boundingBox();
  await expect.poll(async () => (await ball.boundingBox())?.x).not.toBe(before?.x);
  await expect(page.getByRole("button", { name: /AI 助手/ })).toHaveCount(0);
});
