import { expect, test, type FrameLocator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import * as XLSX from "xlsx";

const frame = (page: Page) => page.frameLocator('iframe[title="单车指标变动归因模型"]');
const csv = (tool: FrameLocator, name: string, text: string) =>
  tool.locator("#file").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) });

test.beforeEach(async ({ page }) => {
  await page.goto("/finance/margin-analysis/");
  await expect(frame(page).getByRole("heading", { level: 1 })).toHaveText("单车边际从 4.11 降到 3.84");
});

test("an Excel file with a revenue denominator reads as a ratio", async ({ page }) => {
  const tool = frame(page);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["月份", "国家", "销量", "净收入", "毛利"],
    ["2026-01", "中国", 10, 1000, 200],
    ["2026-02", "中国", 12, 1200, 360],
  ]), "经营明细");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["字段", "指标角色"], ["净收入", "分母"], ["毛利", "分子"],
  ]), "字段字典");
  await tool.locator("#file").setInputFiles({
    name: "毛利率.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }),
  });
  await expect(tool.getByLabel("当期", { exact: true })).toHaveValue("2026-02");
  await tool.getByLabel("指标", { exact: true }).selectOption({ label: "毛利/净收入" });
  await expect(tool.getByRole("heading", { level: 1 })).toHaveText("毛利/净收入从 20.0% 升到 30.0%");
  await expect(tool.locator("#effects")).toContainText("净收入占比变化");
});

test("both templates download and the Excel one uploads straight back", async ({ page }) => {
  const tool = frame(page);
  await tool.getByRole("button", { name: "数据与设置" }).click();
  for (const [label, file] of [["下载 CSV 模板", "单车归因模板.csv"], ["下载 Excel 模板", "单车归因模板.xlsx"]]) {
    const waiting = page.waitForEvent("download");
    await tool.getByRole("button", { name: label }).click();
    const download = await waiting;
    expect(download.suggestedFilename()).toBe(file);
    await tool.locator("#file").setInputFiles({ name: file, mimeType: "application/octet-stream", buffer: await readFile(await download.path()) });
    await expect(tool.getByRole("dialog")).toBeHidden();
    await expect(tool.getByRole("heading", { level: 1 })).toHaveText("单车边际从 4.11 降到 3.84");
    await expect(tool.locator("#source")).toContainText(file);
    await tool.getByRole("button", { name: "数据与设置" }).click();
  }
});

test("a rejected file explains itself and leaves the current analysis alone", async ({ page }) => {
  const tool = frame(page), title = tool.getByRole("heading", { level: 1 });
  await csv(tool, "两期.csv", "月份,国家,销量,边际\n2026-01,中国,10,200\n2026-02,中国,12,360");
  await expect(title).toHaveText("单车边际从 20 升到 30");
  await csv(tool, "一期.csv", "月份,国家,销量,边际\n2026-02,中国,10,500");
  const drawer = tool.getByRole("dialog", { name: "数据与设置" });
  await expect(drawer.getByRole("alert")).toContainText("至少需要两个有效月份");
  await tool.getByLabel("按最细组合算，再汇总").check();
  await drawer.getByRole("button", { name: "关闭" }).click();
  await expect(title).toHaveText("单车边际从 20 升到 30");
});

test("clicking a bar drills in, and the baseline can be any level above", async ({ page }) => {
  const tool = frame(page), title = tool.getByRole("heading", { level: 1 });
  await tool.getByRole("button", { name: /^Cargo，贡献/ }).click();
  await expect(title).toContainText("Cargo 的单车边际从");
  await tool.getByRole("button", { name: "看对整体的影响" }).click();
  await expect(title).toHaveText("Cargo 把整体单车边际拉低了 0.319");
  await tool.locator("button.col").first().click();
  const baseline = tool.getByLabel("影响基准");
  await expect(baseline).toHaveValue("0");
  await baseline.selectOption({ label: "Cargo" });
  await expect(title).toContainText("把 Cargo 的单车边际拉");
  await tool.getByRole("navigation", { name: "当前范围" }).getByRole("button", { name: "全部" }).click();
  await expect(title).toHaveText("单车边际从 4.11 降到 3.84");
});

test("numeric codes stay items, and an exited one shows its effect on the whole", async ({ page }) => {
  const tool = frame(page);
  await csv(tool, "编码.csv", "月份,国家,车型编码,销量,边际\n2026-01,巴西,001,100,1000\n2026-01,智利,002,100,600\n2026-02,巴西,001,100,1100");
  await expect(tool.getByRole("tab", { name: "车型编码" })).toBeVisible();
  await tool.getByRole("button", { name: /^智利，贡献/ }).click();
  await expect(tool.locator("#note")).toContainText("当期没有销量");
  await expect(tool.getByRole("button", { name: "看自身变动" })).toBeDisabled();
  await expect(tool.locator("#chart")).toContainText("002");
});

test("field roles can be corrected without losing the chosen metric", async ({ page }) => {
  const tool = frame(page);
  await csv(tool, "字段.csv", "月份,国家,批次,销量,净收入,边际\n2026-01,巴西,1,100,3000,1000\n2026-02,巴西,2,100,3300,1200");
  await expect(tool.getByRole("tab", { name: "批次" })).toHaveCount(0);
  await tool.getByLabel("指标", { exact: true }).selectOption({ label: "单车净收入" });
  await tool.getByRole("button", { name: "数据与设置" }).click();
  await tool.locator("#fields").getByLabel("批次").selectOption("dimension");
  await tool.getByRole("button", { name: "关闭" }).click();
  await expect(tool.getByRole("tab", { name: "批次" })).toBeVisible();
  await expect(tool.getByRole("heading", { level: 1 })).toHaveText("单车净收入从 30 升到 33");
});

test("filters narrow the whole, and the table downloads plain numbers", async ({ page }) => {
  const tool = frame(page);
  await csv(tool, "国家.csv", "月份,国家,销量,边际\n" + ["2026-01", "2026-02"].flatMap((month, i) =>
    Array.from({ length: 12 }, (_, n) => `${month},国家${n + 1},100,${1000 + n * 100 + i * 60}`)).join("\n"));
  await expect(tool.locator("#chart")).toContainText("其他 4 项");
  await tool.getByRole("button", { name: "筛选" }).click();
  await tool.locator("#filter summary").click();
  await tool.getByRole("searchbox", { name: "找国家" }).fill("国家1");
  await tool.getByRole("button", { name: "只留这些" }).click();
  await expect(tool.locator("#filter summary")).toHaveText("国家 · 选了 4/12");
  await page.keyboard.press("Escape");
  await expect(tool.locator("button.col, div.col")).toHaveCount(6);
  const waiting = page.waitForEvent("download");
  await tool.getByRole("button", { name: "下载表格" }).click();
  const text = await readFile(await (await waiting).path(), "utf8");
  const lines = text.replace("\uFEFF", "").split("\r\n");
  expect(lines[0]).toBe("国家,基期销量,当期销量,基期占比,当期占比,基期单车边际,当期单车边际,结构,费率,贡献");
  expect(lines).toHaveLength(6);
  expect(lines.at(-1)).toMatch(/^合计,400,400,100\.00%,100\.00%,/);
});

test("phones show every item as a row without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const tool = frame(page);
  await expect(tool.locator(".item")).toHaveCount(6);
  expect(await tool.locator("body").evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await tool.getByRole("button", { name: /^Cargo，贡献/ }).click();
  await expect(tool.getByRole("heading", { level: 1 })).toContainText("Cargo");
});
