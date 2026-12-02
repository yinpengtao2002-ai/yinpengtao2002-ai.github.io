import { expect, test } from "@playwright/test";

test("goalkeeper recovers from a failed game download without leaving a dead start button", async ({ page }) => {
  const asset = /\/tools\/goalkeeper-landscape\/assets\/index-[\w-]+\.js/;
  await page.route(asset, route => route.abort("failed"));
  await page.goto("/tools/goalkeeper-landscape/");
  await expect(page.locator("#keeperBootMessage")).toContainText("游戏文件");
  await expect(page.locator("#startButton")).not.toBeVisible();
  await page.unroute(asset);
  await page.getByRole("link", {name:"重新载入"}).click();
  await expect(page.locator("#startButton")).toBeEnabled({timeout:30000});
  await page.locator("#startButton").click();
  await expect(page.locator("#stage")).toHaveAttribute("data-game-active","true");
});

test("goalkeeper shows a graphics-specific fallback if WebGL cannot be created", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      if (type.includes("webgl")) return null;
      return Reflect.apply(original,this,[type,...args]);
    } as typeof original;
  });
  await page.goto("/tools/goalkeeper-landscape/");
  await expect(page.locator("#keeperBootMessage")).toContainText("3D");
  await expect(page.getByRole("link", {name:"重新载入"})).toBeVisible();
  await expect(page.locator("#startButton")).not.toBeVisible();
});

test("goalkeeper serves one module URL across two in-document visits and starts fresh matches", async ({ page }) => {
  await page.goto("/thinking-lab/");
  const stamp=await page.evaluate(()=>performance.timeOrigin);
  const urls=new Set<string>();
  for(let i=0;i<2;i++){
    await page.locator('a[href="/tools/goalkeeper-landscape/"]').click();
    await expect(page.locator("#stage")).toHaveAttribute("data-keeper-load","ready",{timeout:30000});
    urls.add(await page.locator('script[type="module"][src*="/goalkeeper-landscape/assets/"]').evaluate(node=>(node as HTMLScriptElement).src));
    await page.locator("#startButton").click();
    await expect(page.locator("#stage")).toHaveAttribute("data-game-active","true");
    await page.goBack();
    await expect(page.locator('a[href="/tools/goalkeeper-landscape/"]')).toBeVisible();
    expect(await page.evaluate(()=>({runtime:!!Reflect.get(window,"goalkeeperRuntime"),stamp:performance.timeOrigin}))).toEqual({runtime:false,stamp});
  }
  expect(urls.size).toBe(1);
});
