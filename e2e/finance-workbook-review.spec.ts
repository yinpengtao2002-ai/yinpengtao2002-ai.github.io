import { expect, test, type Page } from "@playwright/test";
import * as XLSX from "xlsx";

function workbook(sheets: Record<string, XLSX.WorkSheet>) {
  const book = XLSX.utils.book_new();
  for (const [name, sheet] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, sheet, name);
  return {
    name: "经营明细.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
  };
}

const headers = ["月份", "国家", "销量", "净收入", "成本", "边际"];
const budget = ["2026-01", "甲", 10, 100, -80, 20];

async function uploadBudget(page: Page, actualRows: (string | number | null)[][]) {
  await page.locator("#operation-file-input").setInputFiles(workbook({
    实际: XLSX.utils.aoa_to_sheet([headers, ...actualRows]),
    预算: XLSX.utils.aoa_to_sheet([headers, budget]),
  }));
  await expect(page.locator("#message-area")).toContainText("已导入经营明细");
}

test("budget workbook keeps zero margins and derives missing margins from signed costs", async ({ page }) => {
  await page.goto("/finance/business-analysis/");
  await expect(page.locator("#metrics-grid")).toContainText("利润总额");
  const margin = page.locator("#metrics-grid article").filter({ has: page.getByText("边际总额", { exact: true }) });
  await uploadBudget(page, [["2026-01", "甲", 10, 100, -100, 0]]);
  await expect(margin).toContainText(/实际\s*0\.00 亿元/);
  await uploadBudget(page, [
    ["2026-01", "甲", 10, 100, null, 0],
    ["2026-01", "甲", 10, 100, -80, null],
  ]);
  await expect(margin).toContainText(/实际\s*20\.00 亿元/);
});

test("budget workbook excludes demo deductions and keeps the user's applied costs", async ({ page }) => {
  await page.goto("/finance/business-analysis/");
  await expect(page.locator("#metrics-grid")).toContainText("利润总额");
  await uploadBudget(page, [budget]);
  const profit = page.locator("#metrics-grid article").filter({ has: page.getByText("利润总额", { exact: true }) });
  await expect(profit).toContainText(/实际\s*20\.00 亿元/);
  await expect(profit).toContainText(/预算\s*20\.00 亿元/);
  const row = page.locator("#manual-subject-body tr").first();
  await row.locator('[data-manual-field="subject"]').fill("租金");
  await row.locator('[data-manual-field="actual"]').fill("3");
  await row.locator('[data-manual-field="budget"]').fill("2");
  await page.locator("#btn-apply-subjects").click();
  await expect(profit).toContainText(/实际\s*17\.00 亿元/);
  await uploadBudget(page, [["2026-01", "甲", 10, 100, -70, 30]]);
  await expect(profit).toContainText(/实际\s*27\.00 亿元/);
  await expect(profit).toContainText(/预算\s*18\.00 亿元/);
});

test("legacy subject rows reconcile reported profit and separate headquarters deductions", async ({ page }) => {
  await page.goto("/finance/business-analysis/");
  await expect(page.locator("#metrics-grid")).toContainText("利润总额");
  const margin = page.locator('[data-driver-key="contributionMargin"].metric-card');
  const profit = page.locator('[data-driver-key="profitGap"].metric-card');
  const subjects = [
    ["国家", "科目", "实际", "预算"],
    ["甲", "销量", 10, 10],
    ["甲", "净收入", 100, 100],
    ["甲", "成本", -80, -80],
    ["甲", "利润总额", 0, 10],
    ["", "总部固定费用", 2, 2],
  ];
  await page.locator("#operation-file-input").setInputFiles(workbook({ 科目明细: XLSX.utils.aoa_to_sheet(subjects) }));
  await expect(margin).toContainText(/实际\s*20\.00 亿元/);
  await expect(profit).toContainText(/实际\s*-2\.00 亿元/);
  await expect(profit).toContainText(/预算\s*8\.00 亿元/);

  subjects.push(["", "利润总额", 3, 0]);
  await page.locator("#operation-file-input").setInputFiles(workbook({ 科目明细: XLSX.utils.aoa_to_sheet(subjects) }));
  await expect(profit).toContainText(/实际\s*3\.00 亿元/);
  await expect(profit).toContainText(/预算\s*0\.00 亿元/);
});

test("legacy scenario rows match a separate unit assumption to its volume", async ({ page }) => {
  await page.goto("/finance/business-analysis/");
  await expect(page.locator("#metrics-grid")).toContainText("利润总额");
  const rows = [
    ["月份", "国家", "销量", "单车净收入"],
    ["2026-01", "甲", 10, null],
    ["2026-01", "甲", null, 3],
  ];
  await page.locator("#operation-file-input").setInputFiles(workbook({ 实际: XLSX.utils.aoa_to_sheet(rows) }));
  const revenue = page.locator('[data-driver-key="netRevenue"].metric-card');
  await expect(revenue).toContainText(/实际\s*30\.00 亿元/);
  await expect(revenue).toContainText(/预算\s*0\.00 亿元/);
});

test("sensitivity workbook accepts negative deductions and legacy positive deductions", async ({ page }) => {
  await page.goto("/finance/sensitivity-analysis/");
  await expect(page.locator("#metrics-grid")).toContainText("利润总额");
  const download = page.waitForEvent("download");
  await page.locator("#btn-xlsx-template").click();
  const downloaded = await download;
  const book = XLSX.readFile((await downloaded.path())!);
  const assumptions = XLSX.utils.sheet_to_json<Record<string, string | number>>(book.Sheets[book.SheetNames[0]]);
  for (const sign of [-1, 1]) {
    const values: Record<number, number> = { 1: 10, 2: 100, 3: sign * 80, 6: sign * 5 };
    const rows = assumptions.map((row) => ({ ...row, 基准值: values[Number(row.序号)] ?? 0 }));
    const name = sign < 0 ? "负数扣减.xlsx" : "正数扣减.xlsx";
    await page.locator("#file-input").setInputFiles({ ...workbook({ 敏感性假设: XLSX.utils.json_to_sheet(rows) }), name });
    await expect(page.locator("#message-area")).toContainText(`已导入 ${name}`);
    await expect(page.locator("#metrics-grid")).toContainText(/利润总额\s*持平\s*15\.0 亿元/);
  }
});

test("monthly workbook uses original Excel dates and numeric precision", async ({ page }) => {
  await page.goto("/finance/monthly-trend/");
  await expect(page.locator("#monthly-kpi-strip")).toContainText("最新月份");
  const sheet = XLSX.utils.aoa_to_sheet([
    ["月份", "客户编码", "销量", "净收入"],
    [new Date(2026, 0, 1), 7, 10, 0.4444],
    [new Date(2026, 0, 1), "007", 10, 0.4444],
    [new Date(2026, 1, 1), "007", 10, 0.8888],
  ], { cellDates: true });
  sheet.B2.z = "000";
  sheet.D2.z = sheet.D3.z = sheet.D4.z = "#,##0";
  await page.locator("#monthly-file-input").setInputFiles(workbook({ 经营明细: sheet }));
  await expect(page.locator("#monthly-data-status")).toContainText("经营明细.xlsx");
  await expect(page.locator("#monthly-kpi-strip")).toContainText(/净收入 · 2026年2月\s*0\.9/);
  await expect(page.locator("#monthly-kpi-strip")).toContainText(/年累计 1–2月\s*1\.8/);
  await expect(page.locator("#monthly-structure-chart .legendtext")).toHaveText(["007"]);
});
