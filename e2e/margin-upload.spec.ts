import { expect, test } from "@playwright/test";
import * as XLSX from "xlsx";

test.beforeEach(async ({ page }) => {
  await page.goto("/finance/margin-analysis/");
  const tool = page.frameLocator('iframe[title="单车指标变动归因模型"]');
  await expect(tool.getByRole("heading", { name: "归因总览" })).toBeVisible();
});

test("ratio labels and structure weights follow the workbook denominator", async ({ page }) => {
  const tool = page.frameLocator("iframe");
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["月份", "国家", "销量", "净收入", "毛利"],
    ["2026-01", "中国", 10, 1000, 200],
    ["2026-02", "中国", 12, 1200, 360],
  ]), "经营明细");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["字段", "指标角色"], ["净收入", "分母"], ["毛利", "分子"],
  ]), "字段字典");
  await tool.locator("#file-input-loaded").setInputFiles({
    name: "毛利率.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }),
  });
  await expect(tool.locator("#select-curr-month")).toHaveValue("2026-02");
  await tool.getByLabel("指标口径").selectOption({ label: "比率指标" });
  const metric = tool.getByLabel("当前分析对象");
  await expect(metric.getByRole("option", { name: "毛利/净收入", exact: true })).toBeAttached();
  await metric.selectOption({ label: "毛利/净收入" });
  const totals = tool.locator(".attribution-overview .bridge-step.is-total");
  await expect(totals.first().locator("span")).toHaveText("基期毛利/净收入");
  await expect(totals.first().locator("strong")).toHaveText("20.0%");
  await expect(totals.last().locator("strong")).toHaveText("30.0%");
  await expect(tool.locator(".attribution-overview")).toContainText("国家之间的净收入占比变化");
});

test("rejected single-month replacement preserves the previous analysis on recalculation", async ({ page }) => {
  const tool = page.frameLocator("iframe");
  const upload = tool.locator("#file-input-loaded");
  await upload.setInputFiles({
    name: "原始两期.csv", mimeType: "text/csv",
    buffer: Buffer.from("月份,国家,销量,边际\n2026-01,中国,10,200\n2026-02,中国,12,360"),
  });
  const totals = tool.locator(".attribution-overview .bridge-step.is-total strong");
  await expect(totals.first()).toHaveText("20");
  await expect(totals.last()).toHaveText("30");
  await upload.setInputFiles({
    name: "只有一期.csv", mimeType: "text/csv",
    buffer: Buffer.from("月份,国家,销量,边际\n2026-02,中国,10,500"),
  });
  const dialog = tool.getByRole("dialog");
  await expect(dialog).toContainText("至少需要两个有效月份");
  await dialog.getByRole("button", { name: "我知道了" }).click();
  await tool.getByLabel("归因口径").selectOption("bottom-up");
  await expect(totals.first()).toHaveText("20");
  await expect(totals.last()).toHaveText("30");
});

test("numeric store codes stay available for attribution, including leading zeroes", async ({ page }) => {
  const tool = page.frameLocator("iframe");
  await tool.locator("#file-input-loaded").setInputFiles({
    name: "门店.csv", mimeType: "text/csv",
    buffer: Buffer.from("月份,门店编码,销量,边际\n2026-01,001,10,200\n2026-02,002,20,450"),
  });
  const overview = tool.locator(".attribution-overview");
  await expect(overview).toContainText("按「门店编码」拆分");
  await expect(tool.locator(".chart-level-section").first()).toContainText("001");
  await expect(tool.locator(".chart-level-section").first()).toContainText("002");
});

test("numeric model codes keep a categorical axis and an exited item explains itself", async ({ page }) => {
  const tool = page.frameLocator("iframe");
  await tool.locator("#file-input-loaded").setInputFiles({
    name: "编码.csv", mimeType: "text/csv",
    buffer: Buffer.from("月份,国家,车型编码,销量,边际\n2026-01,巴西,3001,100,-1000\n2026-01,智利,3005,100,-1000\n2026-02,巴西,3001,100,-500\n2026-02,巴西,3500,50,-250"),
  });
  const codes = tool.locator('.chart-level-section[data-level="1"]');
  await expect(codes.locator(".xtick")).toHaveCount(5);
  await expect(tool.locator('.chart-level-section[data-level="0"]')).toContainText("+50.00%");
  await tool.locator("body").evaluate(() => {
    const scope = globalThis as unknown as { handleWaterfallBarClick: (meta: object, dim: string, level: number) => void };
    scope.handleWaterfallBarClick({ type: "item", drillable: true, dimName: "国家", rawValue: "智利" }, "Dim_A", 0);
  });
  await expect(codes).toContainText("当期没有销量，无法拆分自身变动");
  await expect(codes.getByRole("button", { name: /分析自身/ })).toBeDisabled();
});

test("field roles can be corrected after upload", async ({ page }) => {
  const tool = page.frameLocator("iframe");
  await tool.locator("#file-input-loaded").setInputFiles({
    name: "字段.csv", mimeType: "text/csv",
    buffer: Buffer.from("月份,国家,批次,销量,边际\n2026-01,巴西,1,100,1000\n2026-02,巴西,2,100,1200"),
  });
  await expect(tool.locator(".attribution-overview")).not.toContainText("批次");
  await tool.getByRole("button", { name: "调整字段用途" }).click();
  await tool.getByLabel("批次字段用途").selectOption("dimension");
  await tool.getByRole("button", { name: "确认并继续" }).click();
  await expect(tool.locator(".attribution-overview")).toContainText("批次");
});
