import { expect, test } from "@playwright/test";

const PAGES = [["/checkmi/", "BC 经济性"], ["/finance/margin-analysis/", "单车归因"], ["/charts/", "图表制作"], ["/design/", "预算看板"]];

test("every model page switches straight to the others from the side", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(PAGES[0][0]);
  for (const [index, [href, label]] of PAGES.entries()) {
    const nav = page.getByRole("navigation", { name: "切换模型" });
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    // 导航占自己的位置，不盖住模型，也不把页面撑出横向滚动条
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const next = PAGES[(index + 1) % PAGES.length];
    await nav.getByRole("link", { name: next[1], exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${next[0]}$`));
    expect(next[0]).not.toBe(href);
  }
});

test("switching after editing keeps the page with the data open", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto("/finance/margin-analysis/");
  const link = page.getByRole("navigation", { name: "切换模型" }).getByRole("link", { name: "预算看板", exact: true });
  await expect(link).not.toHaveAttribute("target", "_blank");
  await page.frameLocator("iframe").locator("select").first().dispatchEvent("change");
  await expect(link).toHaveAttribute("target", "_blank");
});

test("on phones the model list opens from a button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [href] of PAGES) {
    await page.goto(href);
    const button = page.getByRole("button", { name: "换模型" });
    const nav = page.getByRole("navigation", { name: "切换模型" });
    await expect(nav).toBeHidden();
    await button.click();
    await expect(nav.getByRole("link", { name: "全部模型", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(nav).toBeHidden();
  }
});

test("the contact link opens the contact screen on the homepage", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto("/charts/");
  await page.getByRole("navigation", { name: "切换模型" }).getByRole("link", { name: "联系我", exact: true }).click();
  await expect(page).toHaveURL(/\/#contact$/);
  await expect(page.getByRole("heading", { name: "联系我", exact: true })).toBeInViewport();
  await expect(page.getByRole("link", { name: "LinkedIn" })).toBeInViewport();
});
