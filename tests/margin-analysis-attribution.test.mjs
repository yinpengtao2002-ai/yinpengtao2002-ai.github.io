import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const financeCore = await import("../public/tools/shared/finance-core.js");
globalThis.FinanceCore = financeCore.default;
const financeTemplates = await import("../public/tools/shared/operating-detail-templates.js");
const xlsxModule = await import("xlsx");
const XLSX = xlsxModule.default ?? xlsxModule;
const marginAnalysis = await import("../public/tools/margin-analysis/engine.js");
const marginAnalysisSource = await readFile(new URL("../public/tools/margin-analysis/engine.js", import.meta.url), "utf8");
const marginAnalysisHtml = await readFile(new URL("../public/tools/margin-analysis/index.html", import.meta.url), "utf8");

const {
    calculateGlobalMetrics,
    calculateDimensionPVMEffects,
    calculateBottomUpPVMEffects,
    normalizeUploadedRows,
    applySelectedMetricToRows,
    generateDemoData,
    getTemplateRows,
    sheetRowsToObjects,
    TEMPLATE_HEADERS,
    TEMPLATE_ROLE_ROW,
    TEMPLATE_HEADER_NOTE,
    buildXlsxTemplateWorkbook,
    parseMetricRoleDictionary,
    buildUnitMetricLabel,
    buildMetricDisplayLabel,
    formatMetricNumber,
    formatSignedMetricNumber,
    formatMetricValue,
    formatSignedMetricValue,
    parseCSV,
    selectDefaultComparisonPeriods,
    validateMarginNumericRows,
    formatMarginDataIssues,
} = marginAnalysis.default;

const EPSILON = 1e-9;

function approx(actual, expected, message) {
    assert.ok(
        Math.abs(actual - expected) < EPSILON,
        `${message}: expected ${expected}, received ${actual}`
    );
}

function rowByDim(rows, value) {
    const row = rows.find((item) => item.Dim_A === value);
    assert.ok(row, `Expected row for Dim_A=${value}`);
    return row;
}

function rowByValue(rows, dim, value) {
    const row = rows.find((item) => item[dim] === value);
    assert.ok(row, `Expected row for ${dim}=${value}`);
    return row;
}

test("margin CSV parser supports RFC 4180 multiline fields and trailing cells", () => {
    const rows = parseCSV('\uFEFF月份,大区,销量,边际,备注\r\n2026-01,欧洲,10,20,"第一行\r\n第二行"\r\n2026-02,亚洲,12,24,');
    assert.equal(rows.length, 2);
    assert.equal(rows[0].备注, "第一行\r\n第二行");
    assert.equal(rows[1].备注, "");
});

test("margin period defaults use normalized latest two periods", () => {
    assert.deepEqual(
        selectDefaultComparisonPeriods(["2026-1", "2026-10", "2026-2"]),
        { months: ["2026-01", "2026-02", "2026-10"], baseMonth: "2026-02", currMonth: "2026-10" },
    );
});

test("margin row validation accepts explicit zero values but requires every dimension", () => {
    const result = validateMarginNumericRows([
        { Month: "2026-01", Dim_A: "西班牙", "Sales Volume": 0, Metric_1: 0, Metric_2: "0" },
        { Month: "2026-02", Dim_A: "", "Sales Volume": "0", Metric_1: "0", Metric_2: 0 },
        { Month: "2026-03", Dim_A: "意大利", "Sales Volume": "", Metric_1: "#VALUE!", Metric_2: "200" },
        { Month: "2026-04", Dim_A: "德国", "Sales Volume": "abc", Metric_1: "100", Metric_2: "300" },
    ], [
        { key: "Metric_1", sourceHeader: "边际" },
        { key: "Metric_2", sourceHeader: "净收入" },
    ], ["Dim_A"], {
        sheet: "经营明细",
        firstDataRow: 2,
        dimNames: { Dim_A: "国家" },
    });

    assert.equal(result.rows[0]["Sales Volume"], 0);
    assert.equal(result.rows[0].Metric_1, 0);
    assert.equal(result.rows[0].Metric_2, 0);
    assert.equal(result.rows[1]["Sales Volume"], 0);
    assert.deepEqual(result.issues.map((issue) => ({ status: issue.status, reason: issue.reason, sheet: issue.sheet, row: issue.row, column: issue.column })), [
        { status: "blank", reason: "required_dimension", sheet: "经营明细", row: 3, column: "国家" },
        { status: "invalid", reason: "not_numeric", sheet: "经营明细", row: 4, column: "边际" },
        { status: "invalid", reason: "not_numeric", sheet: "经营明细", row: 5, column: "销量" },
    ]);
});

test("margin validation messages distinguish period formats from invalid numbers", () => {
    const message = formatMarginDataIssues([
        { status: "invalid", reason: "invalid_period", sheet: "经营明细", row: 3, column: "月份" },
        { status: "invalid", reason: "not_numeric", sheet: "经营明细", row: 4, column: "成本" },
    ]);
    assert.match(message, /「月份」格式无法识别/);
    assert.match(message, /「成本」无法识别为数字/);
});

test("zero-volume global unit metric is explicitly undefined", () => {
    assert.deepEqual(calculateGlobalMetrics([
        { Month: "2026-01", "Sales Volume": 0, "Total Margin": 100 },
    ], "2026-01"), {
        totalVol: 0,
        totalMargin: 100,
        avgMargin: null,
        status: "undefined_zero_volume",
    });
});

test("dimension aggregation safely preserves special object keys and numeric zero", () => {
    const rows = [
        { Month: "base", Dim_A: "__proto__", "Sales Volume": 10, "Total Margin": 100 },
        { Month: "base", Dim_A: 0, "Sales Volume": 10, "Total Margin": 200 },
        { Month: "curr", Dim_A: "__proto__", "Sales Volume": 10, "Total Margin": 110 },
        { Month: "curr", Dim_A: 0, "Sales Volume": 10, "Total Margin": 220 },
    ];
    const base = calculateGlobalMetrics(rows, "base");
    const current = calculateGlobalMetrics(rows, "curr");
    const effects = calculateDimensionPVMEffects(rows, "base", "curr", "Dim_A", current.totalVol, base.totalVol, base.avgMargin);
    assert.deepEqual(new Set(effects.map((row) => row.Dim_A)), new Set(["__proto__", "0"]));
});

test("current-dimension attribution splits mix and rate for comparable items", () => {
    const data = [
        { Month: "base", Dim_A: "A", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "base", Dim_A: "B", "Sales Volume": 100, "Total Margin": 2000 },
        { Month: "curr", Dim_A: "A", "Sales Volume": 150, "Total Margin": 1800 },
        { Month: "curr", Dim_A: "B", "Sales Volume": 50, "Total Margin": 900 },
    ];

    const base = calculateGlobalMetrics(data, "base");
    const curr = calculateGlobalMetrics(data, "curr");
    const effects = calculateDimensionPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );

    const a = rowByDim(effects, "A");
    approx(a.Mix_Effect, -1.25, "A mix effect");
    approx(a.Rate_Effect, 1.5, "A rate effect");
    approx(a.Total_Contribution, 0.25, "A total contribution");

    const b = rowByDim(effects, "B");
    approx(b.Mix_Effect, -1.25, "B mix effect");
    approx(b.Rate_Effect, -0.5, "B rate effect");
    approx(b.Total_Contribution, -1.75, "B total contribution");

    const totalContribution = effects.reduce((sum, row) => sum + row.Total_Contribution, 0);
    approx(totalContribution, curr.avgMargin - base.avgMargin, "sum ties to unit margin movement");
});

test("new and exited dimension items are treated as structure effect", () => {
    const data = [
        { Month: "base", Dim_A: "A", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "base", Dim_A: "B", "Sales Volume": 100, "Total Margin": 2000 },
        { Month: "curr", Dim_A: "A", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "curr", Dim_A: "C", "Sales Volume": 100, "Total Margin": 3000 },
    ];

    const base = calculateGlobalMetrics(data, "base");
    const curr = calculateGlobalMetrics(data, "curr");
    const effects = calculateDimensionPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );

    const retained = rowByDim(effects, "A");
    approx(retained.Mix_Effect, 0, "retained item mix effect");
    approx(retained.Rate_Effect, 0, "retained item rate effect");

    const exited = rowByDim(effects, "B");
    approx(exited.Mix_Effect, -2.5, "exited item mix effect");
    approx(exited.Rate_Effect, 0, "exited item rate effect");

    const added = rowByDim(effects, "C");
    approx(added.Mix_Effect, 7.5, "new item mix effect");
    approx(added.Rate_Effect, 0, "new item rate effect");

    const totalContribution = effects.reduce((sum, row) => sum + row.Total_Contribution, 0);
    approx(totalContribution, curr.avgMargin - base.avgMargin, "sum ties to unit margin movement");
});

test("zero-volume nonzero-margin rows are included in the same pivot key unit metric", () => {
    const data = [
        { Month: "base", Dim_A: "Core", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "base", Dim_A: "Core", "Sales Volume": 0, "Total Margin": 100 },
        { Month: "curr", Dim_A: "Core", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "curr", Dim_A: "Core", "Sales Volume": 0, "Total Margin": 200 },
    ];

    const base = calculateGlobalMetrics(data, "base");
    const curr = calculateGlobalMetrics(data, "curr");
    const effects = calculateDimensionPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );

    const core = rowByDim(effects, "Core");
    approx(core.Margin_Unit_Base, 11, "base unit metric includes zero-volume same-key margin");
    approx(core.Margin_Unit_Curr, 12, "current unit metric includes zero-volume same-key margin");
    approx(core.Rate_Effect, 1, "same-key zero-volume margin flows through rate effect after aggregation");
    approx(core.Total_Contribution, 1, "same-key zero-volume margin contribution");

    const totalContribution = effects.reduce((sum, row) => sum + row.Total_Contribution, 0);
    approx(totalContribution, curr.avgMargin - base.avgMargin, "sum ties to true unit metric movement");
});

test("zero-volume margin is aggregated before calculating rate effect", () => {
    const data = [
        { Month: "base", Dim_A: "T19", "Sales Volume": 100, "Total Margin": -1000 },
        { Month: "base", Dim_A: "T19", "Sales Volume": 0, "Total Margin": 5000 },
        { Month: "curr", Dim_A: "T19", "Sales Volume": 200, "Total Margin": -2400 },
        { Month: "curr", Dim_A: "T19", "Sales Volume": 0, "Total Margin": 11000 },
    ];

    const base = calculateGlobalMetrics(data, "base");
    const curr = calculateGlobalMetrics(data, "curr");
    const effects = calculateDimensionPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );

    const t19 = rowByDim(effects, "T19");
    approx(t19.Margin_Unit_Base, 40, "base displayed unit metric includes auxiliary margin");
    approx(t19.Margin_Unit_Curr, 43, "current displayed unit metric includes auxiliary margin");
    approx(t19.Rate_Effect, 3, "rate effect follows aggregated unit metric movement");
    approx(t19.Total_Contribution, curr.avgMargin - base.avgMargin, "total still reconciles");
});

test("negative-volume dimension groups reconcile instead of dropping their margin", () => {
    const data = [
        { Month: "base", Dim_A: "Core", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "base", Dim_A: "Return", "Sales Volume": -10, "Total Margin": -100 },
        { Month: "curr", Dim_A: "Core", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "curr", Dim_A: "Return", "Sales Volume": -10, "Total Margin": -200 },
    ];

    const base = calculateGlobalMetrics(data, "base");
    const curr = calculateGlobalMetrics(data, "curr");
    const effects = calculateDimensionPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );

    const totalContribution = effects.reduce((sum, row) => sum + row.Total_Contribution, 0);
    approx(totalContribution, curr.avgMargin - base.avgMargin, "sum ties to true unit metric movement with negative volume");
});

test("bottom-up attribution calculates leaf mix and rate before rolling up to the visible dimension", () => {
    assert.equal(typeof calculateBottomUpPVMEffects, "function");
    const data = [
        { Month: "base", Dim_A: "EU", Dim_B: "T19", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "base", Dim_A: "EU", Dim_B: "T1E", "Sales Volume": 100, "Total Margin": 3000 },
        { Month: "curr", Dim_A: "EU", Dim_B: "T19", "Sales Volume": 50, "Total Margin": 500 },
        { Month: "curr", Dim_A: "EU", Dim_B: "T1E", "Sales Volume": 150, "Total Margin": 4500 },
    ];

    const base = calculateGlobalMetrics(data, "base");
    const curr = calculateGlobalMetrics(data, "curr");
    const layeredEffects = calculateDimensionPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );
    const bottomUpEffects = calculateBottomUpPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        ["Dim_A", "Dim_B"],
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );

    const layeredEu = rowByDim(layeredEffects, "EU");
    approx(layeredEu.Mix_Effect, 0, "layered region mix effect");
    approx(layeredEu.Rate_Effect, 5, "layered region rate effect");

    const bottomUpEu = rowByDim(bottomUpEffects, "EU");
    approx(bottomUpEu.Mix_Effect, 5, "bottom-up rolls leaf structure into parent mix");
    approx(bottomUpEu.Rate_Effect, 0, "bottom-up preserves leaf rate split");
    approx(bottomUpEu.Total_Contribution, layeredEu.Total_Contribution, "bottom-up parent contribution still reconciles");
});

test("bottom-up attribution aggregates zero-volume amount rows into the same finest-grain key before rate calculation", () => {
    const data = [
        { Month: "base", Dim_A: "EU", Dim_B: "T19", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "base", Dim_A: "EU", Dim_B: "T19", "Sales Volume": 0, "Total Margin": 500 },
        { Month: "curr", Dim_A: "EU", Dim_B: "T19", "Sales Volume": 100, "Total Margin": 1200 },
        { Month: "curr", Dim_A: "EU", Dim_B: "T19", "Sales Volume": 0, "Total Margin": 800 },
    ];

    const base = calculateGlobalMetrics(data, "base");
    const curr = calculateGlobalMetrics(data, "curr");
    const effects = calculateBottomUpPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        ["Dim_A", "Dim_B"],
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );

    const eu = rowByDim(effects, "EU");
    approx(eu.Margin_Unit_Base, 15, "base leaf unit metric includes zero-volume amount");
    approx(eu.Margin_Unit_Curr, 20, "current leaf unit metric includes zero-volume amount");
    approx(eu.Mix_Effect, 0, "same leaf has no structure movement");
    approx(eu.Rate_Effect, 5, "zero-volume amount flows through leaf rate effect");
    approx(eu.Total_Contribution, curr.avgMargin - base.avgMargin, "bottom-up zero-volume total reconciles");
});

test("bottom-up drilled global impact ties child rows back to the parent leaf rollup", () => {
    const data = [
        { Month: "base", Dim_A: "EU", Dim_B: "DE", Dim_C: "T19", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "base", Dim_A: "EU", Dim_B: "FR", Dim_C: "T1E", "Sales Volume": 100, "Total Margin": 3000 },
        { Month: "base", Dim_A: "NA", Dim_B: "US", Dim_C: "T19", "Sales Volume": 200, "Total Margin": 4000 },
        { Month: "curr", Dim_A: "EU", Dim_B: "DE", Dim_C: "T19", "Sales Volume": 50, "Total Margin": 500 },
        { Month: "curr", Dim_A: "EU", Dim_B: "FR", Dim_C: "T1E", "Sales Volume": 150, "Total Margin": 4500 },
        { Month: "curr", Dim_A: "NA", Dim_B: "US", Dim_C: "T19", "Sales Volume": 200, "Total Margin": 4000 },
    ];

    const base = calculateGlobalMetrics(data, "base");
    const curr = calculateGlobalMetrics(data, "curr");
    const leafDims = ["Dim_A", "Dim_B", "Dim_C"];
    const parentEffects = calculateBottomUpPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        leafDims,
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );
    const euParentContribution = rowByDim(parentEffects, "EU").Total_Contribution;
    const euRows = data.filter(row => row.Dim_A === "EU");
    const childEffects = calculateBottomUpPVMEffects(
        euRows,
        "base",
        "curr",
        "Dim_B",
        leafDims,
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );
    const childContribution = childEffects.reduce((sum, row) => sum + row.Total_Contribution, 0);

    approx(childContribution, euParentContribution, "bottom-up child global impact should equal parent bar contribution");
    approx(rowByValue(childEffects, "Dim_B", "DE").Total_Contribution, 1.25, "DE lower-margin volume reduction contribution");
    approx(rowByValue(childEffects, "Dim_B", "FR").Total_Contribution, 1.25, "FR higher-margin volume increase contribution");
});

test("drilled global-impact decomposition ties back to parent bar contribution", () => {
    const data = [
        { Month: "base", Dim_A: "EU", Dim_B: "DE", "Sales Volume": 100, "Total Margin": 1000 },
        { Month: "base", Dim_A: "EU", Dim_B: "FR", "Sales Volume": 80, "Total Margin": 1200 },
        { Month: "base", Dim_A: "NA", Dim_B: "US", "Sales Volume": 120, "Total Margin": 2400 },
        { Month: "curr", Dim_A: "EU", Dim_B: "DE", "Sales Volume": 110, "Total Margin": 1320 },
        { Month: "curr", Dim_A: "EU", Dim_B: "FR", "Sales Volume": 60, "Total Margin": 780 },
        { Month: "curr", Dim_A: "NA", Dim_B: "US", "Sales Volume": 130, "Total Margin": 2600 },
    ];

    const base = calculateGlobalMetrics(data, "base");
    const curr = calculateGlobalMetrics(data, "curr");
    const parentEffects = calculateDimensionPVMEffects(
        data,
        "base",
        "curr",
        "Dim_A",
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );
    const euParentContribution = rowByDim(parentEffects, "EU").Total_Contribution;

    const euRows = data.filter((row) => row.Dim_A === "EU");
    const childGlobalEffects = calculateDimensionPVMEffects(
        euRows,
        "base",
        "curr",
        "Dim_B",
        curr.totalVol,
        base.totalVol,
        base.avgMargin
    );
    const childContribution = childGlobalEffects.reduce((sum, row) => sum + row.Total_Contribution, 0);

    approx(childContribution, euParentContribution, "EU child decomposition should equal parent bar height");
});

test("adaptive metric formatter preserves small unit values", () => {
    assert.equal(typeof formatMetricNumber, "function");
    assert.equal(typeof formatSignedMetricNumber, "function");
    assert.equal(formatMetricNumber(2923.2), "2,923");
    assert.equal(formatMetricNumber(23.4), "23.4");
    assert.equal(formatMetricNumber(2.18), "2.18");
    assert.equal(formatMetricNumber(0.236), "0.236");
    assert.equal(formatSignedMetricNumber(0.24), "+0.24");
    assert.equal(formatSignedMetricNumber(-0.236), "-0.236");
});

test("spreadsheet template keeps a clean row-1 data sheet and separate guidance sheets", () => {
    assert.match(TEMPLATE_HEADER_NOTE, /可直接修改标题行/);
    assert.match(TEMPLATE_HEADER_NOTE, /插入或删除维度列/);
    assert.match(TEMPLATE_HEADER_NOTE, /表头、样本类型和指标角色/);
    assert.doesNotMatch(TEMPLATE_HEADER_NOTE, /销量列之后的数值列/);
    assert.doesNotMatch(TEMPLATE_HEADER_NOTE, /数据口径/);
    assert.match(TEMPLATE_HEADER_NOTE, /备注/);
    assert.match(TEMPLATE_HEADER_NOTE, /扣减项建议按负数填写/);
    assert.equal(typeof buildXlsxTemplateWorkbook, "function");
    const workbook = buildXlsxTemplateWorkbook(XLSX);
    assert.deepEqual(workbook.SheetNames, ["经营明细", "填表说明", "字段字典"]);
    const dataSheet = workbook.Sheets["经营明细"];
    const dataRows = XLSX.utils.sheet_to_json(dataSheet, { header: 1, defval: "" });
    assert.deepEqual(dataRows[0], TEMPLATE_HEADERS);
    assert.ok(!dataRows.slice(1).flat().includes("数据口径"));
    assert.match(dataSheet["!autofilter"].ref, /^A1:N\d+$/);
    assert.equal(dataSheet["!cols"].length, TEMPLATE_HEADERS.length);

    const dictionaryRows = XLSX.utils.sheet_to_json(workbook.Sheets["字段字典"], { header: 1, defval: "" });
    assert.deepEqual(parseMetricRoleDictionary(dictionaryRows), {
        "销量": "denominator",
        "净收入": "numerator",
        "成本": "numerator",
        "边际": "numerator",
    });

    const rows = sheetRowsToObjects([
        [TEMPLATE_HEADER_NOTE],
        [],
        ["月份", "大区", "国家", "销量", "指标总额"],
        ["2025-01", "欧洲区", "德国", 100, 3000],
    ]);
    const normalized = normalizeUploadedRows(rows);

    assert.equal(normalized.missingCols.length, 0);
    assert.deepEqual(normalized.dimCols, ["Dim_A", "Dim_B"]);
    assert.equal(normalized.dimNames.Dim_A, "大区");
    assert.equal(normalized.rows[0].Month, "2025-01");
    assert.equal(normalized.rows[0].Dim_B, "德国");
});

test("template sample rows use negative costs as financial deductions", () => {
    assert.equal(typeof getTemplateRows, "function");
    assert.deepEqual(getTemplateRows(), financeTemplates.default.getOperatingDetailTemplateRowsForModel("margin-analysis"));
    assert.equal(new Set(getTemplateRows().map((row) => row.月份)).size, 2);
    assert.ok(getTemplateRows().every((row) => !("数据口径" in row)));
    getTemplateRows().forEach((row) => {
        assert.ok(row["成本"] < 0, "template cost should be negative");
        approx(row["净收入"] + row["成本"], row["边际"], "template margin should equal revenue plus cost");
    });
});

test("uploaded sheets can expose multiple metrics after sales volume for single-vehicle analysis", () => {
    assert.equal(typeof normalizeUploadedRows, "function");
    assert.equal(typeof applySelectedMetricToRows, "function");

    const normalized = normalizeUploadedRows([
        { "月份": "2025-01", "大区": "欧洲区", "国家": "德国", "销量": 100, "净收入": 9000, "成本": 7000, "边际": 2000 },
        { "月份": "2025-02", "大区": "欧洲区", "国家": "德国", "销量": 120, "净收入": 10800, "成本": 7800, "边际": 3000 },
    ]);

    assert.equal(normalized.missingCols.length, 0);
    assert.deepEqual(normalized.dimCols, ["Dim_A", "Dim_B"]);
    assert.deepEqual(normalized.metricColumns.map(metric => metric.metricType), ["净收入", "成本", "边际"]);
    assert.deepEqual(normalized.metricColumns.map(metric => metric.sourceHeader), ["净收入", "成本", "边际"]);
    assert.equal(normalized.rows[0][normalized.metricColumns[2].key], 2000);

    const marginRows = applySelectedMetricToRows(normalized.rows, normalized.metricColumns[2].key);
    assert.equal(marginRows[0]["Total Margin"], 2000);
    assert.equal(marginRows[1]["Total Margin"], 3000);
});

test("template role row marks denominator and numerator metrics for ratio analysis", () => {
    assert.deepEqual(TEMPLATE_ROLE_ROW, [
        "指标角色", "", "", "", "", "", "", "", "", "", "分母", "分子", "分子", "分子"
    ]);
    assert.match(TEMPLATE_HEADER_NOTE, /指标角色/);
    assert.match(TEMPLATE_HEADER_NOTE, /分母/);
    assert.match(TEMPLATE_HEADER_NOTE, /分子/);

    const parsed = sheetRowsToObjects([
        TEMPLATE_ROLE_ROW,
        TEMPLATE_HEADERS,
        ["2025-01", "欧洲区", "德国", "品牌A", "品牌市场A", "直营", "业务A", "T19", "ICE", "", 100, 9000, -7000, 2000],
    ]);
    assert.equal(parsed.__metricRolesByHeader["销量"], "denominator");
    assert.equal(parsed.__metricRolesByHeader["净收入"], "numerator");
    assert.equal(parsed.__metricRolesByHeader["成本"], "numerator");
    assert.equal(parsed.__metricRolesByHeader["边际"], "numerator");
    assert.equal(parsed.length, 1);
});

test("role-marked denominator supports ratio-style uploads", () => {
    const parsed = sheetRowsToObjects([
        ["指标角色", "", "", "分母", "分子"],
        ["月份", "大区", "国家", "净收入", "毛利"],
        ["2025-01", "欧洲区", "德国", 1000, 200],
        ["2025-02", "欧洲区", "德国", 1200, 300],
    ]);
    const normalized = normalizeUploadedRows(parsed);

    assert.equal(normalized.missingCols.length, 0);
    assert.equal(normalized.denominatorLabel, "净收入");
    assert.deepEqual(normalized.dimCols, ["Dim_A", "Dim_B"]);
    assert.deepEqual(normalized.metricColumns.map(metric => metric.metricType), ["毛利"]);
    assert.deepEqual(normalized.metricColumns.map(metric => metric.denominatorLabel), ["净收入"]);
    assert.equal(normalized.rows[0]["Sales Volume"], 1000);
    assert.equal(normalized.rows[0]["Total Margin"], 200);

    const ratioRows = applySelectedMetricToRows(normalized.rows, normalized.metricColumns[0].key);
    assert.equal(calculateGlobalMetrics(ratioRows, "2025-01").avgMargin, 0.2);
    assert.equal(calculateGlobalMetrics(ratioRows, "2025-02").avgMargin, 0.25);
});

test("explicit denominator role is not overwritten by a legacy sales column", () => {
    const parsed = sheetRowsToObjects([
        ["指标角色", "", "", "分母", "分子", ""],
        ["月份", "大区", "国家", "净收入", "毛利", "销量"],
        ["2025-01", "欧洲区", "德国", 1000, 200, 9],
    ]);
    const normalized = normalizeUploadedRows(parsed);

    assert.equal(normalized.denominatorLabel, "净收入");
    assert.equal(normalized.rows[0]["Sales Volume"], 1000);
    assert.equal(normalized.rows[0][normalized.metricColumns[0].key], 200);
    assert.equal(normalized.dimCols.length, 2);
});

test("legacy metric total column remains compatible as the default margin metric", () => {
    const normalized = normalizeUploadedRows([
        { "月份": "2025-01", "大区": "欧洲区", "国家": "德国", "销量": 100, "指标总额": 3000 },
    ]);

    assert.equal(normalized.missingCols.length, 0);
    assert.deepEqual(normalized.metricColumns.map(metric => metric.metricType), ["边际"]);
    assert.equal(normalized.rows[0][normalized.metricColumns[0].key], 3000);
    assert.equal(normalized.rows[0]["Total Margin"], 3000);
});

test("unit metric naming stays single-vehicle by default and supports configurable unit names", () => {
    assert.equal(typeof buildUnitMetricLabel, "function");
    assert.equal(buildUnitMetricLabel("车", "边际"), "单车边际");
    assert.equal(buildUnitMetricLabel("台", "边际"), "单台边际");
    assert.equal(buildUnitMetricLabel("个", "净收入"), "单个净收入");
    assert.equal(buildUnitMetricLabel("", "净收入"), "单车净收入");
    assert.equal(buildUnitMetricLabel("只", ""), "单只边际");
    assert.equal(buildUnitMetricLabel("台", "单台边际"), "单台边际");

    assert.match(marginAnalysisHtml, /<title>单车指标变动归因模型<\/title>/);
    assert.doesNotMatch(marginAnalysisHtml, /单均|单位指标变动分析模型/);
});

test("visual metric basis controls unit labels versus ratio labels without auto-naming rates", () => {
    assert.equal(typeof buildMetricDisplayLabel, "function");
    assert.equal(buildMetricDisplayLabel("毛利", "车", "净收入", "number"), "单车毛利");
    assert.equal(buildMetricDisplayLabel("毛利", "车", "净收入", "percent"), "毛利/净收入");
    assert.equal(buildMetricDisplayLabel("边际", "台", "销量", "number"), "单台边际");
    assert.equal(buildMetricDisplayLabel("边际", "台", "销量", "percent"), "边际/销量");
    assert.doesNotMatch(marginAnalysisSource, /毛利率/);
});

test("percent metric display formats ratios without currency", () => {
    assert.equal(typeof formatMetricValue, "function");
    assert.equal(typeof formatSignedMetricValue, "function");
    assert.equal(formatMetricValue(0.236, "percent"), "23.6%");
    assert.equal(formatSignedMetricValue(0.024, "percent"), "+2.4%");
    assert.equal(formatSignedMetricValue(-0.024, "percent"), "-2.4%");
});

test("demo data gives revenue, cost, and margin distinct unit-metric movements", () => {
    assert.equal(typeof generateDemoData, "function");
    const normalized = normalizeUploadedRows(generateDemoData());
    assert.deepEqual(normalized.metricColumns.map(metric => metric.metricType), ["净收入", "成本", "边际"]);
    const [baseMonth, currentMonth] = selectDefaultComparisonPeriods(
        normalized.rows.map((row) => row.Month),
    ).months;

    const deltas = {};
    normalized.metricColumns.forEach((metric) => {
        const rows = applySelectedMetricToRows(normalized.rows, metric.key);
        const base = calculateGlobalMetrics(rows, baseMonth).avgMargin;
        const current = calculateGlobalMetrics(rows, currentMonth).avgMargin;
        deltas[metric.metricType] = current - base;
    });

    assert.ok(Math.abs(deltas["净收入"]) > 0.01, "demo net revenue should visibly move");
    assert.ok(Math.abs(deltas["成本"] + deltas["边际"]) > 0.01, "demo cost and margin should not be mirror images");
    normalized.rows.forEach((row) => {
        assert.ok(row.Metric_2 < 0, "demo cost should be negative");
        approx(row.Metric_1 + row.Metric_2, row.Metric_3, "demo margin should equal revenue plus cost");
    });
});

test("demo data provides a richer drill path for first-time exploration", () => {
    const demoRows = generateDemoData();
    const normalized = normalizeUploadedRows(demoRows);

    assert.ok(demoRows.length >= 24, "demo data should include enough paired rows to make filters and drilldown meaningful");
    assert.deepEqual(normalized.dimCols, ["Dim_A", "Dim_B", "Dim_C", "Dim_D", "Dim_E", "Dim_F", "Dim_G", "Dim_H"]);

    const uniqueCount = (field) => new Set(demoRows.map(row => row[field])).size;
    assert.ok(uniqueCount("大区") >= 4, "demo should span multiple regions");
    assert.ok(uniqueCount("国家") >= 8, "demo should span many countries");
    assert.ok(uniqueCount("品牌市场") >= 3, "demo should include brand-market drilldown");
    assert.ok(uniqueCount("经营模式") >= 2, "demo should include operating modes");
    assert.ok(uniqueCount("业务单元") >= 3, "demo should include business units");
    assert.ok(uniqueCount("车型") >= 4, "demo should span several model families");
    assert.ok(uniqueCount("燃油品类") >= 3, "demo should include fuel or energy categories");
    assert.ok(uniqueCount("品牌") >= 3, "demo should include brand-level drilldown");
});

test("business headers map into dimensions and all uploaded dimensions are enabled by default", () => {
    assert.equal(typeof normalizeUploadedRows, "function");

    const rows = [
        { "月份": "2025-01", "大区": "欧洲区", "国家": "德国", "车型": "T19", "燃油品类": "PHEV", "品牌": "品牌A", "渠道": "直营", "客户类型": "集团客户", "销量": 100, "指标总额": 1000 },
        { "月份": "2025-02", "大区": "欧洲区", "国家": "法国", "车型": "T19", "燃油品类": "PHEV", "品牌": "品牌A", "渠道": "经销", "客户类型": "零售客户", "销量": 120, "指标总额": 1800 },
    ];

    const normalized = normalizeUploadedRows(rows);
    assert.deepEqual(normalized.dimCols, ["Dim_A", "Dim_B", "Dim_C", "Dim_D", "Dim_E", "Dim_F", "Dim_G"]);
    assert.deepEqual(normalized.dimNames, {
        Dim_A: "大区",
        Dim_B: "国家",
        Dim_C: "车型",
        Dim_D: "燃油品类",
        Dim_E: "品牌",
        Dim_F: "渠道",
        Dim_G: "客户类型",
    });
    assert.equal(normalized.rows[0].Month, "2025-01");
    assert.equal(normalized.rows[0].Dim_A, "欧洲区");
    assert.equal(normalized.rows[0].Dim_F, "直营");
    assert.equal(normalized.rows[1].Dim_G, "零售客户");
    assert.equal(normalized.rows[1]["Sales Volume"], 120);
    assert.equal(normalized.rows[1]["Total Margin"], 1800);
    assert.deepEqual(normalized.metricColumns.map(metric => metric.metricType), ["边际"]);
});

test("contributions reconcile when a period carries amounts without volume", () => {
    const row = (Month, Dim_A, Dim_B, volume, amount) => ({ Month, Dim_A, Dim_B, "Sales Volume": volume, "Total Margin": amount });
    const cases = {
        rebateLine: [row("b", "X", "car", 100, 1000), row("b", "X", "rebate", 0, -100), row("c", "X", "car", 100, 1000), row("c", "X", "rebate", 0, -300)],
        currentOnly: [row("b", "X", "car", 100, 1000), row("c", "X", "car", 100, 1000), row("c", "X", "rebate", 0, -300)],
        baseAmountThenVolume: [row("b", "X", "car", 100, 1000), row("b", "Y", "new", 0, -200), row("c", "X", "car", 100, 1000), row("c", "Y", "new", 20, 300)],
        volumeThenAmount: [row("b", "X", "car", 100, 1000), row("b", "Y", "old", 20, 300), row("c", "X", "car", 100, 1000), row("c", "Y", "old", 0, -50)],
    };
    for (const [name, rows] of Object.entries(cases)) {
        const base = calculateGlobalMetrics(rows, "b");
        const curr = calculateGlobalMetrics(rows, "c");
        for (const method of ["layered", "bottom-up"]) {
            for (const dim of ["Dim_A", "Dim_B"]) {
                const effects = marginAnalysis.default.calculateAttributionEffects(
                    rows, "b", "c", dim, curr.totalVol, base.totalVol, base.avgMargin, method, ["Dim_A", "Dim_B"],
                );
                approx(effects.reduce((sum, item) => sum + item.Total_Contribution, 0), curr.avgMargin - base.avgMargin, `${name} ${method} ${dim}`);
            }
        }
    }
});

test("per-unit columns are re-weighted by volume and rate columns are never summed", () => {
    const parsed = normalizeUploadedRows(parseCSV("月份,国家,销量,单车边际,边际率\n2026-01,巴西,100,10,5%\n2026-01,智利,300,20,8%"));
    assert.deepEqual(parsed.metricColumns.map((metric) => metric.sourceHeader), ["单车边际"]);
    assert.deepEqual(parsed.ignoredRateColumns, ["边际率"]);
    const validated = validateMarginNumericRows(parsed.rows, parsed.metricColumns, parsed.dimCols);
    const rows = applySelectedMetricToRows(marginAnalysis.default.expandPerUnitMetrics(validated.rows, parsed.metricColumns), "Metric_1");
    approx(calculateGlobalMetrics(rows, "2026-01").avgMargin, 17.5, "volume-weighted unit margin");

    const both = normalizeUploadedRows(parseCSV("月份,国家,销量,边际,单车边际\n2026-01,巴西,100,1000,10"));
    assert.deepEqual(both.metricColumns.map((metric) => metric.sourceHeader), ["边际"]);
});

test("text dimensions with financial names stay dimensions", () => {
    const parsed = normalizeUploadedRows(parseCSV("月份,费用项,利润中心,收入归属,销量,边际\n2026-01,返利,PC01,华东,100,1000"));
    assert.deepEqual(Object.values(parsed.dimNames), ["费用项", "利润中心", "收入归属"]);
    assert.deepEqual(parsed.metricColumns.map((metric) => metric.sourceHeader), ["边际"]);
    assert.equal(financeCore.default.parseFinanceNumber("PC01").status, "invalid");
    assert.equal(financeCore.default.parseFinanceNumber("5万台").value, 50000);
});

test("duplicate headers are rejected and GBK CSV files decode", () => {
    assert.throws(() => parseCSV("月份,国家,销量,边际,边际\n2026-01,巴西,1,2,3"), /同名列「边际」/);
    const gbk = Uint8Array.from([0xd4, 0xc2, 0xb7, 0xdd, 0x2c, 0xcf, 0xfa, 0xc1, 0xbf]);
    assert.equal(marginAnalysis.default.decodeCsvText(gbk.buffer), "月份,销量");
    assert.equal(marginAnalysis.default.decodeCsvText(new TextEncoder().encode("月份,销量").buffer), "月份,销量");
});

test("default periods read as budget or prior actual to latest actual", () => {
    const pick = (values) => { const { baseMonth, currMonth } = selectDefaultComparisonPeriods(values); return [baseMonth, currMonth]; };
    assert.deepEqual(pick(["2026-06预算", "2026-06实际"]), ["2026-06__budget", "2026-06__actual"]);
    assert.deepEqual(pick(["2026-05实际", "2026-06预算", "2026-06实际", "2026-07预算"]), ["2026-05__actual", "2026-06__actual"]);
    assert.equal(marginAnalysis.default.formatPeriodLabel("2026-06__budget"), "2026-06 预算");
});

test("demo shows every model improving while the overall unit margin falls", () => {
    const parsed = normalizeUploadedRows(generateDemoData());
    const rows = applySelectedMetricToRows(parsed.rows, "Metric_3");
    const base = calculateGlobalMetrics(rows, "2026-05");
    const curr = calculateGlobalMetrics(rows, "2026-06");
    assert.ok(curr.avgMargin < base.avgMargin);
    calculateDimensionPVMEffects(rows, "2026-05", "2026-06", "Dim_G", curr.totalVol, base.totalVol, base.avgMargin)
        .forEach((item) => assert.ok(item.Margin_Unit_Curr > item.Margin_Unit_Base, item.Dim_G));
});

test("the page loads engine and interface with one shared version", () => {
    const versions = [...marginAnalysisHtml.matchAll(/(?:src|href)="[^"]+\.(?:js|css)\?v=([\w-]+)"/g)].map((match) => match[1]);
    assert.equal(versions.length, 5);
    assert.equal(new Set(versions).size, 1);
    assert.doesNotMatch(marginAnalysisSource, /document\.|window\./, "the engine stays free of page code");
});

test("contribution labels tell zero from too small to show", () => {
    const { formatContributionLabel } = marginAnalysis.default;
    assert.equal(formatContributionLabel(0), "0");
    assert.equal(formatContributionLabel(0.0002), "≈0");
    assert.equal(formatContributionLabel(0.017), "+0.017");
});

test("a drilled item is measured against the whole or any level above it", () => {
    const { analyze } = marginAnalysis.default;
    const row = (Month, Dim_A, Dim_B, Dim_C, volume, amount) => ({ Month, Dim_A, Dim_B, Dim_C, "Sales Volume": volume, Metric_1: amount });
    const rows = [
        row("b", "EU", "DE", "Sedan", 100, 1000), row("b", "EU", "DE", "SUV", 50, 600), row("b", "EU", "FR", "Sedan", 80, 1200), row("b", "NA", "US", "Sedan", 200, 3000),
        row("c", "EU", "DE", "Sedan", 110, 1210), row("c", "EU", "DE", "SUV", 70, 910), row("c", "EU", "FR", "Sedan", 70, 980), row("c", "NA", "US", "Sedan", 210, 3150),
    ];
    const dims = ["Dim_A", "Dim_B", "Dim_C"];
    const path = [{ dim: "Dim_A", value: "EU" }, { dim: "Dim_B", value: "DE" }];
    for (const mode of ["layered", "bottom-up"]) {
        const run = (options) => analyze(rows, { metric: "Metric_1", base: "b", curr: "c", dims, mode, ...options });
        const deep = { dim: "Dim_C", path };
        const whole = run({ dim: "Dim_A" });
        approx(whole.total, whole.self.curr.avgMargin - whole.self.base.avgMargin, `${mode} whole reconciles`);

        const self = run(deep);
        assert.equal(self.impact, false);
        approx(self.total, self.self.curr.avgMargin - self.self.base.avgMargin, `${mode} self reconciles`);

        const onAll = run({ ...deep, view: "impact" });
        assert.equal(onAll.ref.base.totalVol, 430);
        approx(onAll.total, run({ dim: "Dim_B" }).items.find((item) => item.name === "DE").Total_Contribution, `${mode} impact on everything equals its bar`);

        const onRegion = run({ ...deep, view: "impact", anchor: 1 });
        assert.equal(onRegion.ref.base.totalVol, 230);
        approx(onRegion.total, run({ dim: "Dim_B", path: path.slice(0, 1) }).items.find((item) => item.name === "DE").Total_Contribution, `${mode} impact on the region equals its bar there`);
        assert.equal(run({ ...deep, view: "impact", anchor: 9 }).depth, 1, "an item is never its own baseline");
    }
    const filtered = analyze(rows, { metric: "Metric_1", base: "b", curr: "c", dim: "Dim_B", dims, hidden: { Dim_A: new Set(["NA"]) } });
    assert.deepEqual(filtered.items.map((item) => item.name).sort(), ["DE", "FR"]);
    assert.equal(filtered.ref.base.totalVol, 230);
});

test("an item missing in one period falls back to its impact view", () => {
    const rows = [["b", "X", 100, 1000], ["b", "Y", 50, 300], ["c", "X", 100, 1100]]
        .map(([Month, Dim_A, volume, amount]) => ({ Month, Dim_A, Dim_B: "all", "Sales Volume": volume, Metric_1: amount }));
    const gone = marginAnalysis.default.analyze(rows, { metric: "Metric_1", base: "b", curr: "c", dim: "Dim_B", dims: ["Dim_A", "Dim_B"], path: [{ dim: "Dim_A", value: "Y" }] });
    assert.equal(gone.missing, "当期没有");
    assert.equal(gone.impact, true);
    approx(gone.total, (50 / 150) * (1300 / 150 - 6), "exit effect");
});

test("downloaded templates upload straight back with the same data", () => {
    const { buildCsvTemplate, parseWorkbook, isRatioDenominator } = marginAnalysis.default;
    const bytes = XLSX.write(buildXlsxTemplateWorkbook(XLSX), { bookType: "xlsx", type: "array" });
    const demo = normalizeUploadedRows(generateDemoData());
    for (const rows of [parseWorkbook(XLSX, new Uint8Array(bytes)), parseCSV(`\uFEFF${buildCsvTemplate()}`)]) {
        const parsed = normalizeUploadedRows(rows);
        assert.deepEqual(parsed.missingCols, []);
        assert.deepEqual(parsed.dimCols, demo.dimCols);
        const checked = validateMarginNumericRows(parsed.rows, parsed.metricColumns, parsed.dimCols);
        assert.deepEqual(checked.issues, []);
        assert.equal(checked.rows.length, demo.rows.length);
        approx(checked.rows.reduce((sum, row) => sum + row.Metric_3, 0), demo.rows.reduce((sum, row) => sum + Number(row.Metric_3), 0), "margin total");
    }
    assert.equal(isRatioDenominator("净收入"), true);
    assert.equal(isRatioDenominator("销量"), false);
    assert.equal(isRatioDenominator("交付量"), false);
});
