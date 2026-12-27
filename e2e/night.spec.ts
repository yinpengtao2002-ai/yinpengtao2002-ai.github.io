import { expect, test, type Page } from "@playwright/test";
import { hostedToolContent } from "../src/lib/data/thinkingLabContent";
import { thinkingContent } from "../src/lib/data/generated/content";
import { financeModels } from "../src/lib/finance/modelRegistry";

const MODELS = financeModels.map(({ title, card }) => card.name ?? title);
const LAB = ["守门小游戏", "字幕工作台", ...thinkingContent.map(({ title }) => title)];

const name = (page: Page, text: string) => page.getByRole("link", { name: text, exact: true });
const lit = (page: Page) => page.locator('li a[aria-current="true"]');

/** 拨一下滚轮，等它换过去 */
const wheel = async (page: Page, delta: number, expected: string) => {
  await page.mouse.wheel(0, delta);
  await expect(lit(page)).toHaveText(expected);
  // 一次切换之后有个短暂的停顿，不停下来就算同一下
  await page.waitForTimeout(450);
};

const ready = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await page.mouse.move(900, 400);
};

test.describe("wide screens", () => {
  test.use({ viewport: { width: 1440, height: 810 } });

  for (const [path, names] of [["/finance/", MODELS], ["/thinking-lab/", LAB]] as const) {
    test(`the wheel goes through everything on ${path} and starts over, both ways`, async ({ page }) => {
      await ready(page, path);
      await expect(lit(page)).toHaveText(names[0]);
      for (const next of [...names.slice(1), names[0]]) await wheel(page, 120, next);
      await wheel(page, -120, names.at(-1)!);
      expect(await page.evaluate(() => scrollY)).toBe(0);
    });
  }

  test("moving the mouse across changes nothing; a name switches first and opens next", async ({ page }) => {
    await ready(page, "/finance/");
    for (const model of MODELS) await name(page, model).hover();
    await expect(lit(page)).toHaveText(MODELS[0]);
    await name(page, "部门预算看板").click();
    await expect(lit(page)).toHaveText("部门预算看板");
    expect(new URL(page.url()).pathname).toBe("/finance/");
    const screen = page.getByRole("img", { name: /部门预算看板/ });
    await expect(screen).toBeVisible();
    await expect(page.getByRole("img", { name: /单车指标变动归因模型/ })).toBeHidden();
    await screen.click();
    await page.waitForURL("**/design/");
    await page.goBack();
    await expect(lit(page)).toHaveText("部门预算看板");
  });

  test("the keyboard lights what it reaches, and arrows go round", async ({ page }) => {
    await ready(page, "/finance/");
    await page.getByRole("link", { name: "联系我" }).focus();
    for (const model of MODELS) {
      await page.keyboard.press("Tab");
      await expect(name(page, model)).toBeFocused();
      await expect(lit(page)).toHaveText(model);
    }
    await page.keyboard.press("ArrowDown");
    await expect(lit(page)).toHaveText(MODELS[0]);
    await page.keyboard.press("ArrowUp");
    await expect(lit(page)).toHaveText(MODELS.at(-1)!);
  });

  test("articles stand apart from tools, and the homepage leads straight to them", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "全部文章", exact: true }).click();
    await page.waitForURL("**/thinking-lab/#articles");
    const article = thinkingContent[0];
    await expect(lit(page)).toHaveText(article.title);
    await expect(page.getByRole("region", { name: "工具" }).getByRole("listitem")).toHaveCount(2);
    await expect(page.getByRole("region", { name: "文章" }).getByRole("listitem")).toHaveCount(thinkingContent.length);
    await page.getByText("读全文").first().click();
    await page.waitForURL(`**${article.href}/`);
    await page.goBack();
    await expect(lit(page)).toHaveText(article.title);
  });
});

test("everything stays on one screen from laptops to a phone on its side", async ({ page }) => {
  for (const [width, height] of [[1920, 970], [1366, 625], [1024, 700], [844, 390]]) {
    await page.setViewportSize({ width, height });
    for (const [path, names] of [["/finance/", MODELS], ["/thinking-lab/", LAB]] as const) {
      await page.goto(path);
      const at = `${path} ${width}x${height}`;
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), at).toBeLessThanOrEqual(0);
      for (const text of names) await expect(name(page, text), `${at} ${text}`).toBeInViewport({ ratio: 1 });
    }
  }
});

test.describe("phones", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test("a tap switches, the next one opens, and nothing sticks out sideways", async ({ page }) => {
    await page.goto("/finance/");
    await page.waitForLoadState("networkidle");
    await name(page, "图表制作工具").tap();
    await expect(lit(page)).toHaveText("图表制作工具");
    expect(new URL(page.url()).pathname).toBe("/finance/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await name(page, "图表制作工具").tap();
    await page.waitForURL("**/charts/");
  });

  test("a sideways swipe over the picture goes to the next one", async ({ page }) => {
    await page.goto("/thinking-lab/");
    await page.waitForLoadState("networkidle");
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
      client.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: 300 }] });
    await touch("touchStart", 300);
    for (const x of [260, 200, 140]) await touch("touchMove", x);
    await touch("touchEnd");
    await expect(lit(page)).toHaveText("字幕工作台");
    expect(new URL(page.url()).pathname).toBe("/thinking-lab/");
  });
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  for (const [width, height] of [[1440, 810], [390, 844]]) {
    test(`every model, tool and article has its link at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/finance/");
      await expect(page.getByRole("heading", { level: 1, name: "财务模型" })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("img", { name: /单车指标变动归因模型/ })).toBeInViewport({ ratio: 0.98 });
      for (const [i, model] of MODELS.entries()) await expect(name(page, model)).toHaveAttribute("href", `${financeModels[i].href}/`);
      await page.goto("/thinking-lab/");
      await expect(page.getByRole("heading", { level: 1, name: "工具与思考" })).toBeInViewport({ ratio: 1 });
      for (const { href } of [...hostedToolContent, ...thinkingContent]) await expect(page.locator(`li > a[href="${href}/"]`)).toBeVisible();
    });
  }
});

test("the navigation sits exactly where the homepage's does", async ({ page }) => {
  const sizes = [[1440, 810], [768, 1024], [390, 844], [320, 568]];
  const places = async () => {
    const found = [];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      found.push(await page.locator("header a").evaluateAll((links) => links.slice(0, 4).map((link) => {
        const { x, y, width, height } = link.getBoundingClientRect();
        return [link.textContent, x, y, width, height].join(" ");
      })));
    }
    return found;
  };
  await page.goto("/");
  const home = await places();
  for (const path of ["/finance/", "/thinking-lab/", "/not-there/"]) {
    await page.goto(path);
    // 404 页打开时会轻轻上移一下，等它停
    await expect.poll(places, path).toEqual(home);
  }
});
