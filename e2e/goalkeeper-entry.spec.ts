import { expect, test } from "@playwright/test";

for (const changed of [false, true]) {
  test(`goalkeeper recovers automatically from a rollout 404 (new filename: ${changed})`, async ({ page }) => {
    let first = "", requests = 0;
    const script = /\/tools\/goalkeeper-landscape\/assets\/index-[\w-]+\.js/;
    if (changed) await page.route("**/tools/goalkeeper-landscape/runtime-assets.json", route =>
      route.fulfill({json:{"index.html":{file:"assets/index-nextRelease.js",isEntry:true}}}));
    await page.route(script, async route => {
      requests++;
      if (requests === 1) {
        first = route.request().url();
        await route.fulfill({status:404, body:"retired"});
      } else {
        const response = await route.fetch({url:first});
        await route.fulfill({response});
      }
    });
    await page.goto("/tools/goalkeeper-landscape/");
    const stage = page.locator("#stage");
    await expect(stage).toHaveAttribute("data-keeper-load","ready",{timeout:25000});
    expect(requests).toBe(2);
    await page.locator("#startButton").click();
    await expect(stage).toHaveAttribute("data-game-active","true");
  });
}

test("goalkeeper uses the full playable surface on a small landscape phone", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: {width: 568, height: 320}, isMobile: true, hasTouch: true });
  try {
    const p = await ctx.newPage();
    await p.goto("/tools/goalkeeper-landscape/");
    await p.locator("#startButton").tap();
    await expect(p.locator("#stage")).toHaveAttribute("data-game-active","true");
    expect(await p.locator("#stage").evaluate(el => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, innerWidth-r.right, innerHeight-r.bottom];
    })).toEqual([0, 0, 0, 0]);
  } finally { await ctx.close(); }
});

test("goalkeeper pause sends keyboard focus to the visible resume action", async ({ page }) => {
  await page.goto("/tools/goalkeeper-landscape/");
  await page.locator("#startButton").click();
  const pause = page.locator("#pauseButton"), resume = page.locator("#pauseResumeButton");
  await pause.focus();
  await page.keyboard.press("Enter");
  await expect(resume).toBeFocused({timeout:2000});
  await expect(page.locator("#soundButton")).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect(pause).toBeFocused();
  await expect(page.locator("#stage")).toHaveAttribute("data-game-active", "true");
  await expect(page.locator("#soundButton")).toBeEnabled();
});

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
    await page.locator('li > a[href="/tools/goalkeeper-landscape/"]').click();
    await expect(page.locator("#stage")).toHaveAttribute("data-keeper-load","ready",{timeout:30000});
    urls.add(await page.locator('script[type="module"][src*="/goalkeeper-landscape/assets/"]').evaluate(node=>(node as HTMLScriptElement).src));
    await page.locator("#startButton").click();
    await expect(page.locator("#stage")).toHaveAttribute("data-game-active","true");
    await page.goBack();
    await expect(page.locator('li > a[href="/tools/goalkeeper-landscape/"]')).toBeVisible();
    expect(await page.evaluate(()=>({runtime:!!Reflect.get(window,"goalkeeperRuntime"),stamp:performance.timeOrigin}))).toEqual({runtime:false,stamp});
  }
  expect(urls.size).toBe(1);
});

test("goalkeeper starts in portrait when the device never acknowledges the orientation lock", async ({ browser }) => {
  const ctx = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try {
    const page=await ctx.newPage();
    await page.addInitScript(()=>{
      Object.defineProperty(Element.prototype,"requestFullscreen",{value:()=>Promise.resolve()});
      Object.defineProperty(screen.orientation,"lock",{value:()=>new Promise(()=>{})});
    });
    await page.goto("/tools/goalkeeper-landscape/");
    await expect(page.locator("#stage")).toHaveAttribute("data-keeper-load","ready",{timeout:30000});
    await page.locator("#startButton").tap();
    await expect(page.locator("#stage")).toHaveAttribute("data-game-active","true",{timeout:3000});
    await expect(page.locator("#stage")).toHaveAttribute("data-mobile-landscape","forced");
  } finally { await ctx.close(); }
});

test("goalkeeper preserves a paused match through a prolonged loss of WebGL", async ({page}) => {
  await page.addInitScript(()=>{
    const gl=WebGL2RenderingContext.prototype;
    const native=gl.getExtension;
    gl.getExtension=function(name:string) {
      const ext=Reflect.apply(native,this,[name]);
      if(name!=="WEBGL_lose_context" || !ext) return ext;
      Reflect.set(window,"qaRestoreKeeperGL",()=>ext.restoreContext());
      return {loseContext:()=>ext.loseContext(),restoreContext(){}};
    };
  });
  await page.goto("/tools/goalkeeper-landscape/");
  const stage=page.locator("#stage");
  await expect(stage).toHaveAttribute("data-keeper-load","ready",{timeout:30000});
  await page.locator("#startButton").click();
  await expect(stage).toHaveAttribute("data-game-active","true");
  const stamp=await page.evaluate(()=>{
    document.querySelector<HTMLCanvasElement>("#gameCanvas")!.getContext("webgl2")!
      .getExtension("WEBGL_lose_context")!.loseContext();
    return performance.timeOrigin;
  });
  await expect(stage).toHaveAttribute("data-keeper-load","context-failed",{timeout:6500});
  await expect(page.getByRole("link",{name:"重新载入"})).toBeVisible();
  await page.evaluate(()=>Reflect.get(window,"qaRestoreKeeperGL")());
  await expect(stage).toHaveAttribute("data-keeper-load","ready",{timeout:5000});
  await expect(page.locator("#pauseResumeButton")).toBeVisible();
  await page.locator("#pauseResumeButton").click();
  await expect(stage).toHaveAttribute("data-game-active","true");
  expect(await page.evaluate(()=>performance.timeOrigin)).toBe(stamp);
});
