import { expect, test, type Page } from "@playwright/test";
import * as XLSX from "xlsx";

type Cells = (string | number)[][];

function workbook(sheets: Record<string, Cells>, percentCells: string[] = []) {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    for (const cell of percentCells) sheet[cell].z = "0%";
    XLSX.utils.book_append_sheet(book, sheet, name);
  }
  return {
    name: "经营口径验收.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
  };
}

async function uploadTrend(page: Page, rows: Cells, percentCells: string[] = []) {
  await page.goto("/finance/monthly-trend/");
  await expect(page.locator("#monthly-kpi-strip")).toContainText("最新月份");
  await page.locator("#monthly-file-input").setInputFiles(workbook({ 经营明细: rows }, percentCells));
  await expect(page.locator("#monthly-data-status")).toContainText("经营口径验收.xlsx");
}

function series(page: Page, chart: string, name: string) {
  return page.locator(chart).evaluate((el, seriesName) => {
    type Trace = { name: string; y: (number | null)[] };
    return (el as HTMLElement & { data?: Trace[] }).data?.find((trace) => trace.name === seriesName)?.y;
  }, name);
}

test("monthly rates and uploaded unit prices use their denominators across channels and months", async ({ page }) => {
  await uploadTrend(page, [
    ["月份", "渠道", "销量", "净收入", "边际", "毛利", "毛利率", "单价"],
    ["2026-01", "甲", 1, 1, 0, 0.2, 0.2, 2],
    ["2026-01", "乙", 99, 99, 0, 39.6, 0.4, 10],
    ["2026-02", "甲", 2, 2, 0, 1, 0.5, 5],
  ]);
  await page.locator("#monthly-metric-select").selectOption("毛利率");
  const kpis = page.locator("#monthly-kpi-strip");
  await expect(kpis).toContainText(/年累计 1–2月\s*40%/);
  await expect(kpis).not.toContainText("% %");
  await expect.poll(() => series(page, "#monthly-trend-chart", "毛利率")).toEqual([expect.closeTo(39.8, 8), 50]);
  await expect.poll(() => series(page, "#monthly-trend-chart", "单价")).toEqual([9.92, 5]);
  await expect(kpis).not.toContainText("单车毛利率");
  await expect(page.locator("#monthly-structure-chart")).toContainText("不适用结构占比");
});

test("monthly rates without a known denominator show individual observations and mark an aggregate unavailable", async ({ page }) => {
  await uploadTrend(page, [
    ["月份", "渠道", "销量", "毛利率"],
    ["2026-01", "甲", 1, 0.2],
    ["2026-02", "甲", 2, 0.2],
    ["2026-02", "乙", 2, 0.4],
  ]);
  await expect(page.locator("#monthly-kpi-strip")).toContainText(/毛利率 · 2026年2月\s*—/);
  await expect.poll(() => series(page, "#monthly-trend-chart", "毛利率")).toEqual([20, null]);
});

test("reported margins can be weighted by revenue when the workbook omits gross profit", async ({ page }) => {
  await uploadTrend(page, [
    ["月份", "渠道", "销量", "净收入", "毛利率"],
    ["2026-01", "甲", 1, 20, "20%"],
    ["2026-01", "乙", 1, 80, "40%"],
    ["2026-02", "甲", 1, 0, "0%"],
  ]);
  await page.locator("#monthly-metric-select").selectOption("毛利率");
  await expect.poll(() => series(page, "#monthly-trend-chart", "毛利率")).toEqual([36, null]);
  await expect(page.locator("#monthly-kpi-strip")).toContainText(/毛利率 · 2026年2月\s*—/);
});

test("a year-on-year comparison can be charted with no month-on-month baseline", async ({ page }) => {
  await uploadTrend(page, [
    ["月份", "渠道", "销量", "净收入"],
    ["2025-01", "甲", 1, 100],
    ["2026-01", "甲", 1, 120],
  ]);
  await expect(page.locator("#monthly-kpi-strip")).toContainText(/同比\s*\+20%/);
  await expect.poll(() => series(page, "#monthly-mom-chart", "同比变化率")).toEqual([20]);
});

test("formatted Excel rates, percent text and legacy percentage points retain their scale", async ({ page }) => {
  await uploadTrend(page, [
    ["月份", "国家", "销量", "毛利率"],
    ["2026-01", "甲", 1, 1.754],
    ["2026-02", "甲", 1, -1.751],
    ["2026-03", "甲", 1, "-165%"],
    ["2026-04", "甲", 1, 180],
  ], ["D2", "D3"]);
  await expect.poll(() => series(page, "#monthly-trend-chart", "毛利率")).toEqual([
    expect.closeTo(175.4, 8), expect.closeTo(-175.1, 8), -165, 180,
  ]);
  await expect(page.locator("#monthly-kpi-strip")).toContainText(/毛利率 · 2026年4月\s*180%/);
});

test("zero-budget total and unit gauges display the difference and an inapplicable completion rate", async ({ page }) => {
  await page.goto("/finance/business-analysis/");
  await expect(page.locator("#metrics-grid")).toContainText("利润总额");
  const headers = ["月份", "国家", "销量", "净收入", "成本", "边际"];
  await page.locator("#operation-file-input").setInputFiles(workbook({
    实际: [headers, ["2026-01", "甲", 1, 30, -10, 20]],
    预算: [headers, ["2026-01", "甲", 1, 10, -10, 0]],
  }));
  await expect(page.locator("#message-area")).toContainText("已导入经营明细");
  for (const driver of ["contributionMargin", "unitContributionMargin"]) {
    const card = page.locator(`.metric-card[data-driver-key="${driver}"]`);
    await expect(card).toContainText("不适用");
    await expect(card).toContainText("+20.00");
  }
});
