/**
 * 企业 FBP 利润敏感性分析 - official finance page engine.
 * Scope is intentionally limited to /finance/sensitivity-analysis.
 */

import {
    FINANCE_WORKBENCH_MOBILE_QUERY,
    isFinanceWorkbenchMobileViewport
} from "../../../lib/finance/workbench-breakpoints.ts";
import {
    clearFinanceEngineBindingMarkers,
    createFinanceEngineLifecycle
} from "../../../lib/finance/browser-engine-lifecycle.ts";
import { renderPlotlyAccessibleData } from "../../../lib/finance/chart-accessibility.ts";
import { normalizePlotlyLayout, normalizePlotlyTraces } from "../../../lib/finance/plotly-layout.ts";
import {
    createTemplateDataSheet,
    createTemplateInfoSheet
} from "../../../lib/finance/template-workbook.ts";

const lifecycle = createFinanceEngineLifecycle();

function renderAccessiblePlot(target, data, layout, config) {
    const result = Plotly.react(target, normalizePlotlyTraces(data), normalizePlotlyLayout(layout), config);
    const chartId = typeof target === "string" ? target : target?.id;
    if (chartId) renderPlotlyAccessibleData(chartId, data);
    return result;
}

let DRIVER_DEFINITIONS = [
    {
        key: "salesVolume",
        name: "销量",
        aliases: ["volume", "sales", "销量", "销售量"],
        unit: "万辆",
        kind: "volume",
        group: "volume",
        step: 0.1,
        decimals: 1,
        defaultValue: 100,
        defaultRange: 10,
        impact: "positive",
        description: "边际以上项目的销量基础"
    },
    {
        key: "unitNetRevenue",
        name: "单车净收入",
        aliases: ["unitRevenue", "unitNetRevenue", "单车收入", "单车净收入"],
        unit: "万元/辆",
        kind: "unitAmount",
        group: "volume",
        step: 0.1,
        decimals: 2,
        defaultValue: 13.2,
        defaultRange: 1.2,
        impact: "positive",
        description: "每辆车贡献的净收入"
    },
    {
        key: "unitMaterialCost",
        name: "单车材料成本",
        aliases: ["unitMaterialCost", "单车材料成本"],
        unit: "万元/辆",
        kind: "unitAmount",
        group: "volume",
        step: 0.1,
        decimals: 2,
        defaultValue: 7.8,
        defaultRange: 0.6,
        impact: "negative",
        description: "每辆车对应的材料成本"
    },
    {
        key: "unitVariableManufacturingCost",
        name: "单车变动制造费用",
        aliases: ["unitVariableManufacturingCost", "单车变动制造费用"],
        unit: "万元/辆",
        kind: "unitAmount",
        group: "volume",
        step: 0.1,
        decimals: 2,
        defaultValue: 0.9,
        defaultRange: 0.15,
        impact: "negative",
        description: "每辆车对应的变动制造费用"
    },
    {
        key: "unitVariableSalesCost",
        name: "单车变动销售费用",
        aliases: ["unitVariableSalesCost", "单车变动销售费用"],
        unit: "万元/辆",
        kind: "unitAmount",
        group: "volume",
        step: 0.1,
        decimals: 2,
        defaultValue: 0.8,
        defaultRange: 0.15,
        impact: "negative",
        description: "每辆车对应的变动销售费用"
    },
    {
        key: "techDevelopmentFee",
        name: "技术开发费",
        unit: "亿元",
        kind: "amount",
        group: "fixedDeduction",
        step: 1,
        defaultValue: 45,
        defaultRange: 10,
        impact: "negative",
        description: "固定口径下的技术开发投入"
    },
    {
        key: "internationalFixedCost",
        name: "国际固定费用",
        unit: "亿元",
        kind: "amount",
        group: "fixedDeduction",
        step: 1,
        defaultValue: 35,
        defaultRange: 8,
        impact: "negative",
        description: "国际业务固定费用"
    },
    {
        key: "depreciationAmortization",
        name: "折旧加摊销",
        unit: "亿元",
        kind: "amount",
        group: "fixedDeduction",
        step: 1,
        defaultValue: 42,
        defaultRange: 8,
        impact: "negative",
        description: "固定资产折旧与无形资产摊销"
    },
    {
        key: "backOfficeSharedCost",
        name: "后台公共费用",
        unit: "亿元",
        kind: "amount",
        group: "fixedDeduction",
        step: 1,
        defaultValue: 55,
        defaultRange: 10,
        impact: "negative",
        description: "后台职能和公共分摊费用"
    },
    {
        key: "incomeTax",
        name: "所得税",
        aliases: ["incomeTax", "tax", "incomeTaxExpense", "所得税", "税费", "税"],
        unit: "亿元",
        kind: "amount",
        group: "fixedDeduction",
        step: 1,
        defaultValue: 0,
        defaultRange: 0,
        impact: "negative",
        description: "利润口径中的税费扣减项"
    },
    {
        key: "otherBusinessProfit",
        name: "其他业务利润",
        unit: "亿元",
        kind: "amount",
        group: "profitAddition",
        step: 1,
        defaultValue: 18,
        defaultRange: 8,
        impact: "positive",
        description: "固定部分中的利润贡献项目"
    },
    {
        key: "sparePartsProfit",
        name: "备件利润",
        unit: "亿元",
        kind: "amount",
        group: "profitAddition",
        step: 1,
        defaultValue: 25,
        defaultRange: 8,
        impact: "positive",
        description: "固定部分中的利润贡献项目"
    },
    {
        key: "subsidiaryProfit",
        name: "子公司利润",
        unit: "亿元",
        kind: "amount",
        group: "profitAddition",
        step: 1,
        defaultValue: 12,
        defaultRange: 6,
        impact: "positive",
        description: "固定部分中的利润贡献项目"
    }
];

const BASE_DRIVER_DEFINITIONS = DRIVER_DEFINITIONS.map(cloneDriverDefinition);

const METRIC_DEFINITIONS = {
    profit: { label: "利润总额", unit: "amount", decimals: 1 },
    contributionMargin: { label: "边际", unit: "amount", decimals: 1 },
    netRevenue: { label: "净收入", unit: "amount", decimals: 1 },
    salesVolume: { label: "销量", unit: "volume", decimals: 1 },
    unitContributionMargin: { label: "单车边际", unit: "unitAmount", decimals: 2 },
    contributionMarginRate: { label: "边际率", unit: "%", decimals: 1 },
    profitRate: { label: "利润总额率", unit: "%", decimals: 1 }
};

const SENSITIVITY_PERCENT = 10;
const ADJUSTMENT_MIN = -100;
const ADJUSTMENT_MAX = 300;
const ADJUSTMENT_STEP = 0.1;
// The slider covers the common ±50% band so 0% sits in the middle; larger moves (down to −100%,
// up to +300%) are typed into the number box next to it.
const SLIDER_MIN = -50;
const SLIDER_MAX = 50;

const AppState = {
    baseAssumptions: getDefaultAssumptions(),
    assumptions: getDefaultAssumptions(),
    adjustments: getDefaultAdjustments(),
    metric: "profit",
    displayUnit: "亿",
    xDriver: "salesVolume",
    yDriver: "unitMaterialCost",
    matrixSteps: 7,
    targetProfit: 300
};

let driverByKey = Object.fromEntries(DRIVER_DEFINITIONS.map((driver) => [driver.key, driver]));

function cloneDriverDefinition(driver) {
    return {
        ...driver,
        aliases: [...(driver.aliases || [])]
    };
}

function cloneBaseDriverDefinitions() {
    return BASE_DRIVER_DEFINITIONS.map(cloneDriverDefinition);
}

function refreshDriverIndex() {
    driverByKey = Object.fromEntries(DRIVER_DEFINITIONS.map((driver) => [driver.key, driver]));
}

function getDefaultAssumptions() {
    return Object.fromEntries(DRIVER_DEFINITIONS.map((driver) => [driver.key, driver.defaultValue]));
}

function getDefaultAdjustments(definitions = DRIVER_DEFINITIONS) {
    return Object.fromEntries(definitions.map((driver) => [driver.key, 0]));
}

function getAdjustedAssumptions() {
    const adjusted = { ...AppState.baseAssumptions };
    DRIVER_DEFINITIONS.forEach((driver) => {
        const baseValue = Number(AppState.baseAssumptions[driver.key] ?? driver.defaultValue ?? 0);
        const adjustment = Number(AppState.adjustments[driver.key] || 0);
        adjusted[driver.key] = baseValue * (1 + adjustment / 100);
    });
    return sanitizeAssumptions(adjusted);
}

function clampNumber(value, min, max) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return min;
    return Math.min(max, Math.max(min, numeric));
}

function round(value, digits = 2) {
    if (!Number.isFinite(value)) return 0;
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
}

function percentOf(value, denominator) {
    return denominator === 0 ? 0 : (value / denominator) * 100;
}

function isSalesVolumeDriver(driver) {
    return driver.key === "salesVolume";
}

function isUnitRevenueDriver(driver) {
    return driver.group === "volume" && driver.impact === "positive" && driver.kind === "unitAmount";
}

function isUnitVariableCostDriver(driver) {
    return driver.group === "volume" && driver.impact === "negative" && driver.kind === "unitAmount";
}

function getDriversBy(predicate) {
    return DRIVER_DEFINITIONS.filter(predicate);
}

function sanitizeAssumptions(assumptions) {
    const next = { ...assumptions };
    DRIVER_DEFINITIONS.forEach((driver) => {
        next[driver.key] = Math.max(0, Number(next[driver.key] || 0));
    });
    return next;
}

function computeModel(assumptions) {
    const a = sanitizeAssumptions(assumptions);
    const unitRevenueDrivers = getDriversBy(isUnitRevenueDriver);
    const unitVariableCostDrivers = getDriversBy(isUnitVariableCostDriver);
    const fixedDeductionDrivers = getDriversBy((driver) => driver.group === "fixedDeduction");
    const profitAdditionDrivers = getDriversBy((driver) => driver.group === "profitAddition");
    const unitNetRevenue = unitRevenueDrivers.reduce((sum, driver) => sum + a[driver.key], 0);
    const unitVariableCost = unitVariableCostDrivers.reduce((sum, driver) => sum + a[driver.key], 0);
    const netRevenue = a.salesVolume * unitNetRevenue;
    const materialCost = a.salesVolume * (a.unitMaterialCost || 0);
    const variableManufacturingCost = a.salesVolume * (a.unitVariableManufacturingCost || 0);
    const variableSalesCost = a.salesVolume * (a.unitVariableSalesCost || 0);
    const unitContributionMargin = unitNetRevenue - unitVariableCost;
    const variableCostTotal = a.salesVolume * unitVariableCost;
    const contributionMargin = netRevenue - variableCostTotal;
    const fixedDeductionTotal = fixedDeductionDrivers.reduce((sum, driver) => sum + a[driver.key], 0);
    const profitAdditionTotal = profitAdditionDrivers.reduce((sum, driver) => sum + a[driver.key], 0);
    const fixedPartNet = fixedDeductionTotal - profitAdditionTotal;
    const profit = contributionMargin - fixedPartNet;

    return {
        ...a,
        unitNetRevenue,
        netRevenue,
        materialCost,
        variableManufacturingCost,
        variableSalesCost,
        unitVariableCost,
        unitContributionMargin,
        materialCostRate: percentOf(materialCost, netRevenue),
        variableManufacturingCostRate: percentOf(variableManufacturingCost, netRevenue),
        variableSalesCostRate: percentOf(variableSalesCost, netRevenue),
        variableCostTotal,
        variableCostRate: percentOf(variableCostTotal, netRevenue),
        contributionMargin,
        contributionMarginRate: percentOf(contributionMargin, netRevenue),
        fixedDeductionTotal,
        profitAdditionTotal,
        fixedPartNet,
        profit,
        profitRate: percentOf(profit, netRevenue)
    };
}

function getMetricDefinition(metricKey = AppState.metric) {
    return METRIC_DEFINITIONS[metricKey] || METRIC_DEFINITIONS.profit;
}

function getMetricValue(result, metricKey = AppState.metric) {
    return Number(result[metricKey] || 0);
}

function formatNumber(value, decimals = 1) {
    if (!Number.isFinite(value)) return "-";
    const normalizedValue = Math.abs(value) < 1e-9 ? 0 : value;
    let displayDecimals = decimals;
    while (
        displayDecimals < 6 &&
        Math.abs(normalizedValue) > 0 &&
        Number(normalizedValue.toFixed(displayDecimals)) === 0
    ) {
        displayDecimals += 1;
    }
    return Number(normalizedValue).toLocaleString("zh-CN", {
        minimumFractionDigits: displayDecimals,
        maximumFractionDigits: displayDecimals
    }).replace(/^-(?=0(?:\.0+)?$)/, "");
}

function formatAmount(value, decimals = 1) {
    const multiplier = AppState.displayUnit === "百万" ? 100 : 1;
    const unit = AppState.displayUnit === "百万" ? "百万元" : "亿元";
    return `${formatNumber(value * multiplier, decimals)} ${unit}`;
}

function formatSignedAmount(value, decimals = 1) {
    const sign = value > 0 ? "+" : "";
    return `${sign}${formatAmount(value, decimals)}`;
}

function formatVolume(value, decimals = 1) {
    return `${formatNumber(value, decimals)} 万辆`;
}

function formatUnitAmount(value, decimals = 2) {
    return `${formatNumber(value, decimals)} 万元/辆`;
}

function formatMetric(value, metricKey = AppState.metric) {
    const definition = getMetricDefinition(metricKey);
    if (definition.unit === "amount") return formatAmount(value, definition.decimals);
    if (definition.unit === "volume") return formatVolume(value, definition.decimals);
    if (definition.unit === "unitAmount") return formatUnitAmount(value, definition.decimals);
    if (definition.unit === "%") return `${formatNumber(value, definition.decimals)}%`;
    return formatNumber(value, definition.decimals);
}

function formatSignedPercent(value, decimals = 0) {
    const numeric = Number(value || 0);
    const sign = numeric > 0 ? "+" : "";
    return `${sign}${formatNumber(numeric, decimals)}%`;
}

function isCompactViewport() {
    return typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches;
}

function metricComparisonMeta(currentValue, baseValue) {
    const current = Number(currentValue || 0);
    const base = Number(baseValue || 0);
    const delta = current - base;
    if (Math.abs(delta) < 1e-9) {
        return {
            status: "持平",
            deltaClass: "neutral",
            deltaText: "0.0%"
        };
    }
    if (Math.abs(base) < 1e-9) {
        return {
            status: current > 0 ? "新增" : "减少",
            deltaClass: current > 0 ? "positive" : "negative",
            deltaText: current > 0 ? "新增" : "减少"
        };
    }

    const deltaPercent = (delta / Math.abs(base)) * 100;
    return {
        status: delta > 0 ? "提升" : "下降",
        deltaClass: delta > 0 ? "positive" : "negative",
        deltaText: formatSignedPercent(deltaPercent, 1)
    };
}

function formatDriverAnalysisValue(key, value, assumptions = AppState.assumptions) {
    const driver = driverByKey[key];
    if (!driver) return formatNumber(value, 2);
    if (driver.kind === "unitAmount") {
        const salesVolume = Number(assumptions.salesVolume || 0);
        const totalAmount = salesVolume * Number(value || 0);
        return `${formatAmount(totalAmount, 1)}｜${formatUnitAmount(value, 2)}`;
    }
    if (driver.kind === "volume") return formatVolume(value, 1);
    return formatAmount(value, 1);
}

function formatDriverAxisValue(key, value) {
    const driver = driverByKey[key];
    if (!driver) return formatNumber(value, 1);
    if (driver.kind === "volume") return formatNumber(value, 1);
    if (driver.kind === "unitAmount") return formatNumber(value, 2);
    return formatNumber(value, 1);
}

function formatMetricCellValue(value, metricKey = AppState.metric) {
    const definition = getMetricDefinition(metricKey);
    if (definition.unit === "amount") return formatNumber(toDisplayAmount(value), 0);
    if (definition.unit === "%") return `${formatNumber(value, 1)}%`;
    return formatNumber(value, definition.decimals);
}

function getSensitivityRange(key) {
    const currentValue = Number(AppState.assumptions[key] || 0);
    return Math.abs(currentValue) * (SENSITIVITY_PERCENT / 100);
}

function calculateSensitivityRows() {
    const baseResult = computeModel(AppState.assumptions);
    const metricKey = "profit";
    const baseMetric = getMetricValue(baseResult, metricKey);

    return DRIVER_DEFINITIONS.map((driver) => {
        const range = getSensitivityRange(driver.key);
        const lowAssumptions = sanitizeAssumptions({
            ...AppState.assumptions,
            [driver.key]: AppState.assumptions[driver.key] - range
        });
        const highAssumptions = sanitizeAssumptions({
            ...AppState.assumptions,
            [driver.key]: AppState.assumptions[driver.key] + range
        });
        const lowMetric = getMetricValue(computeModel(lowAssumptions), metricKey);
        const highMetric = getMetricValue(computeModel(highAssumptions), metricKey);

        return {
            key: driver.key,
            name: driver.name,
            lowValue: lowAssumptions[driver.key],
            highValue: highAssumptions[driver.key],
            lowMetric,
            baseMetric,
            highMetric,
            lowDelta: lowMetric - baseMetric,
            highDelta: highMetric - baseMetric,
            swing: Math.abs(highMetric - lowMetric)
        };
    }).sort((a, b) => b.swing - a.swing);
}

function sequenceAround(baseValue, range, steps) {
    if (steps <= 1 || range === 0) return [baseValue];
    const values = [];
    const start = baseValue - range;
    const step = (range * 2) / (steps - 1);
    for (let index = 0; index < steps; index++) {
        values.push(start + step * index);
    }
    return values;
}

function createMatrixData() {
    const xKey = AppState.xDriver;
    const yKey = AppState.yDriver;
    const steps = isCompactViewport()
        ? 5
        : clampNumber(AppState.matrixSteps, 5, 9);
    const xValues = sequenceAround(
        Number(AppState.assumptions[xKey] || 0),
        getSensitivityRange(xKey),
        steps
    );
    const yValues = sequenceAround(
        Number(AppState.assumptions[yKey] || 0),
        getSensitivityRange(yKey),
        steps
    );

    const z = yValues.map((yValue) => (
        xValues.map((xValue) => {
            const assumptions = sanitizeAssumptions({
                ...AppState.assumptions,
                [xKey]: xValue,
                [yKey]: yValue
            });
            return getMetricValue(computeModel(assumptions));
        })
    ));

    return { xKey, yKey, xValues, yValues, z };
}

function initApp() {
    const root = document.getElementById("sensitivity-tool-root");
    if (!root || root.dataset.initialized === "true") return;
    lifecycle.start();
    root.dataset.initialized = "true";

    renderControlInputs();
    initControlEvents();
    initFileUpload();
    initResponsiveSidebar();
    initChartResizeObserver();
    renderAll();
}

function renderControlInputs() {
    const assumptionsContainer = document.getElementById("assumption-inputs");
    const adjustmentsContainer = document.getElementById("adjustment-inputs");
    const xSelect = document.getElementById("x-driver-select");
    const ySelect = document.getElementById("y-driver-select");
    const groups = [
        { key: "volume", title: "边际以上：量价假设" },
        { key: "fixedDeduction", title: "边际以下：固定扣减项" },
        { key: "profitAddition", title: "边际以下：利润贡献项" }
    ];

    if (assumptionsContainer) {
        assumptionsContainer.innerHTML = "";
    }

    adjustmentsContainer.replaceChildren();
    groups.forEach((group) => {
        const drivers = DRIVER_DEFINITIONS.filter((driver) => driver.group === group.key);
        const groupElement = document.createElement("div");
        groupElement.className = "field-group";
        const groupTitle = document.createElement("div");
        groupTitle.className = "field-group-title";
        groupTitle.textContent = group.title;
        groupElement.append(groupTitle);

        drivers.forEach((driver) => {
            const field = document.createElement("div");
            field.className = "adjustment-field";

            const head = document.createElement("div");
            head.className = "adjustment-head";
            const label = document.createElement("span");
            label.textContent = driver.name;
            const valueLabel = document.createElement("strong");
            valueLabel.id = `adjustment-label-${driver.key}`;
            valueLabel.textContent = formatSignedPercent(AppState.adjustments[driver.key] || 0);
            head.append(label, valueLabel);

            const slider = document.createElement("input");
            slider.id = `adjustment-${driver.key}`;
            slider.className = "adjustment-slider adjustment-input";
            slider.type = "range";
            slider.min = String(SLIDER_MIN);
            slider.max = String(SLIDER_MAX);
            slider.step = String(ADJUSTMENT_STEP);
            slider.dataset.key = driver.key;
            slider.setAttribute("aria-label", `${driver.name}调整幅度`);
            slider.value = String(AppState.adjustments[driver.key] || 0);
            paintSliderFill(slider, AppState.adjustments[driver.key] || 0);

            const meta = document.createElement("div");
            meta.className = "adjustment-meta";
            const current = document.createElement("span");
            current.id = `adjustment-current-${driver.key}`;
            current.textContent = formatDriverAnalysisValue(driver.key, AppState.assumptions[driver.key]);
            const numberLabel = document.createElement("label");
            const numberInput = document.createElement("input");
            numberInput.className = "adjustment-number adjustment-input";
            numberInput.type = "number";
            numberInput.min = String(ADJUSTMENT_MIN);
            numberInput.max = String(ADJUSTMENT_MAX);
            numberInput.step = String(ADJUSTMENT_STEP);
            numberInput.dataset.key = driver.key;
            numberInput.value = String(AppState.adjustments[driver.key] || 0);
            numberLabel.append(numberInput, "%");
            meta.append(current, numberLabel);

            field.append(head, slider, meta);
            groupElement.append(field);
        });

        adjustmentsContainer.append(groupElement);
    });

    xSelect.replaceChildren(...DRIVER_DEFINITIONS.map((driver) => new Option(driver.name, driver.key)));
    ySelect.replaceChildren(...DRIVER_DEFINITIONS.map((driver) => new Option(driver.name, driver.key)));
    xSelect.value = AppState.xDriver;
    ySelect.value = AppState.yDriver;
}

function initControlEvents() {
    lifecycle.listen(document.getElementById("metric-select"), "change", (event) => {
        AppState.metric = event.target.value;
        renderAll();
    });
    lifecycle.listen(document.getElementById("unit-select"), "change", (event) => {
        AppState.displayUnit = event.target.value;
        renderAll();
    });
    lifecycle.listen(document.getElementById("target-profit-input"), "input", (event) => {
        const rawValue = String(event.target.value || "").trim();
        const value = Number(rawValue);
        if (rawValue === "") {
            AppState.targetProfit = null;
            renderAll();
            return;
        }
        AppState.targetProfit = Number.isFinite(value) ? value : null;
        renderAll();
    });
    lifecycle.listen(document.getElementById("x-driver-select"), "change", (event) => {
        AppState.xDriver = event.target.value;
        if (AppState.xDriver === AppState.yDriver) {
            AppState.yDriver = DRIVER_DEFINITIONS.find((driver) => driver.key !== AppState.xDriver).key;
            document.getElementById("y-driver-select").value = AppState.yDriver;
        }
        renderAll();
    });
    lifecycle.listen(document.getElementById("y-driver-select"), "change", (event) => {
        AppState.yDriver = event.target.value;
        if (AppState.xDriver === AppState.yDriver) {
            AppState.xDriver = DRIVER_DEFINITIONS.find((driver) => driver.key !== AppState.yDriver).key;
            document.getElementById("x-driver-select").value = AppState.xDriver;
        }
        renderAll();
    });
    lifecycle.listen(document.getElementById("matrix-steps"), "change", (event) => {
        AppState.matrixSteps = Number(event.target.value);
        renderAll();
    });
    lifecycle.listen(document.getElementById("btn-reset"), "click", resetModel);
    lifecycle.listen(document.getElementById("btn-demo"), "click", () => {
        resetModel();
        showMessage("success", "已加载利润示例数据。");
    });
    lifecycle.listen(document.getElementById("btn-csv-template"), "click", () => downloadTemplate("csv"));
    lifecycle.listen(document.getElementById("btn-xlsx-template"), "click", () => downloadTemplate("xlsx"));
    lifecycle.listen(document.getElementById("sidebar-toggle"), "click", () => toggleSidebar(false));
    lifecycle.listen(document.getElementById("sidebar-expand"), "click", () => toggleSidebar(true));
    lifecycle.listen(document.getElementById("sidebar-backdrop"), "click", () => toggleSidebar(false));

    lifecycle.listen(document.getElementById("adjustment-inputs"), "input", (event) => {
        if (!event.target.classList.contains("adjustment-input")) return;
        const key = event.target.dataset.key;
        AppState.adjustments[key] = round(clampNumber(Number(event.target.value || 0), ADJUSTMENT_MIN, ADJUSTMENT_MAX), 1);
        renderAll();
    });
}

function initFileUpload() {
    const uploadZone = document.getElementById("upload-zone");
    const fileInput = document.getElementById("file-input");

    lifecycle.listen(uploadZone, "dragover", (event) => {
        event.preventDefault();
        uploadZone.classList.add("drag-over");
    });
    lifecycle.listen(uploadZone, "dragleave", () => uploadZone.classList.remove("drag-over"));
    lifecycle.listen(uploadZone, "drop", (event) => {
        event.preventDefault();
        uploadZone.classList.remove("drag-over");
        const file = event.dataTransfer.files[0];
        if (file) handleFile(file);
    });
    lifecycle.listen(fileInput, "change", (event) => {
        const file = event.target.files[0];
        if (file) handleFile(file);
        event.target.value = "";
    });
}

function handleFile(file) {
    const fileName = file.name.toLowerCase();
    if (fileName.endsWith(".csv")) {
        const reader = lifecycle.trackAbortable(new FileReader());
        reader.onload = (event) => {
            try {
                applyImportedRows(parseCsv(event.target.result));
                showMessage("success", `已导入 ${file.name}。`);
            } catch (error) {
                showMessage("error", `导入失败：${error.message}`);
            }
        };
        reader.readAsText(file);
        return;
    }

    if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls")) {
        const reader = lifecycle.trackAbortable(new FileReader());
        reader.onload = (event) => {
            try {
                const workbook = XLSX.read(new Uint8Array(event.target.result), { type: "array" });
                const sheetName = workbook.SheetNames.includes("Assumptions")
                    ? "Assumptions"
                    : workbook.SheetNames[0];
                const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" });
                applyImportedRows(rows);
                showMessage("success", `已导入 ${file.name}。`);
            } catch (error) {
                showMessage("error", `导入失败：${error.message}`);
            }
        };
        reader.readAsArrayBuffer(file);
        return;
    }

    showMessage("error", "请上传 CSV、XLSX 或 XLS 文件。");
}

function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let insideQuotes = false;

    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        const next = text[index + 1];
        if (char === '"' && insideQuotes && next === '"') {
            cell += '"';
            index++;
        } else if (char === '"') {
            insideQuotes = !insideQuotes;
        } else if (char === "," && !insideQuotes) {
            row.push(cell);
            cell = "";
        } else if ((char === "\n" || char === "\r") && !insideQuotes) {
            if (char === "\r" && next === "\n") index++;
            row.push(cell);
            if (row.some((value) => String(value).trim() !== "")) rows.push(row);
            row = [];
            cell = "";
        } else {
            cell += char;
        }
    }

    row.push(cell);
    if (row.some((value) => String(value).trim() !== "")) rows.push(row);
    if (rows.length === 0) return [];

    const headers = rows[0].map((header) => String(header).trim());
    return rows.slice(1).map((values) => {
        const item = {};
        headers.forEach((header, index) => {
            item[header] = values[index] ?? "";
        });
        return item;
    });
}

function applyImportedRows(rows) {
    if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error("文件中没有可读取的数据行");
    }

    const nextDefinitions = cloneBaseDriverDefinitions();
    const nextAssumptions = Object.fromEntries(
        nextDefinitions.map((driver) => [driver.key, AppState.baseAssumptions[driver.key] ?? driver.defaultValue])
    );
    const usedKeys = new Set();
    let matched = 0;
    let importedSalesVolume = nextAssumptions.salesVolume;

    rows.forEach((row, rowIndex) => {
        const rowNumber = getRowNumber(row, rowIndex);
        const name = canonical(getImportedName(row));
        const part = canonical(getImportedPart(row));
        const rawValue = getCell(row, ["基准值", "Value", "Base", "数值", "假设值"]);
        const numericValue = parseNumeric(rawValue);
        if (Number.isFinite(numericValue) && (rowNumber === 1 || name.includes("销量") || part.includes("销量"))) {
            importedSalesVolume = numericValue;
        }
    });

    rows.forEach((row, rowIndex) => {
        let driver = findDriverFromRow(row, rowIndex, nextDefinitions, usedKeys);
        if (!driver) {
            driver = inferCustomDriver(row, rowIndex, usedKeys);
            if (driver) nextDefinitions.push(driver);
        }
        if (!driver) return;
        matched++;
        usedKeys.add(driver.key);

        const importedName = getImportedName(row);
        if (importedName) {
            driver.name = importedName;
            driver.aliases = [...new Set([...(driver.aliases || []), importedName])];
        }

        if (!(driver.key in nextAssumptions)) nextAssumptions[driver.key] = driver.defaultValue;
        const value = normalizeImportedDriverValue(driver, row, getCell(row, ["基准值", "Value", "Base", "数值", "假设值"]), importedSalesVolume);

        if (Number.isFinite(value)) nextAssumptions[driver.key] = value;
    });

    if (matched === 0) {
        throw new Error("没有识别到模板中的序号或名称");
    }

    DRIVER_DEFINITIONS = nextDefinitions;
    refreshDriverIndex();
    AppState.baseAssumptions = sanitizeAssumptions(nextAssumptions);
    AppState.adjustments = getDefaultAdjustments();
    AppState.assumptions = getAdjustedAssumptions();
    if (!driverByKey[AppState.xDriver]) AppState.xDriver = "salesVolume";
    if (!driverByKey[AppState.yDriver] || AppState.yDriver === AppState.xDriver) {
        AppState.yDriver = DRIVER_DEFINITIONS.find((driver) => driver.key !== AppState.xDriver)?.key || "salesVolume";
    }
    renderControlInputs();
    refreshInputValues();
    renderAll();
}

function canonical(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[\s_（）()：:./-]/g, "");
}

function getCell(row, candidates) {
    const entries = Object.entries(row);
    const candidateSet = new Set(candidates.map(canonical));
    for (const [key, value] of entries) {
        if (candidateSet.has(canonical(key))) return value;
    }
    return "";
}

function findDriverFromRow(row, rowIndex = 0, definitions = DRIVER_DEFINITIONS, usedKeys = new Set()) {
    const keyCell = getCell(row, ["Key", "Variable", "Code", "变量代码", "代码", "字段"]);
    const nameCell = getCell(row, ["Name", "Variable Name", "变量", "变量名称", "名称", "科目"]);
    const key = canonical(keyCell);
    const name = canonical(nameCell);
    const byKey = key ? definitions.find((driver) => {
        const driverNames = [driver.key, ...(driver.aliases || [])].map(canonical);
        return driverNames.includes(key);
    }) : null;
    if (byKey && !usedKeys.has(byKey.key)) return byKey;

    const rowNumber = getRowNumber(row, rowIndex);
    const bySequence = definitions[rowNumber - 1];
    if (bySequence && !usedKeys.has(bySequence.key)) return bySequence;

    const byName = definitions.find((driver) => {
        const driverNames = [driver.key, driver.name, ...(driver.aliases || [])].map(canonical);
        return driverNames.includes(name);
    });
    return byName;
}

function parseNumeric(value) {
    if (value === null || value === undefined || value === "") return NaN;
    if (typeof value === "number") return value;
    const cleaned = String(value)
        .trim()
        .replace(/,/g, "")
        .replace(/%/g, "")
        .replace(/万元\/辆|万元\/台|万元每辆|万元每台/g, "")
        .replace(/万台|万辆|台|辆/g, "")
        .replace(/亿元|百万元|万元|元/g, "");
    if (cleaned === "") return NaN;
    return Number(cleaned);
}

function normalizeImportedValue(driver, value) {
    const numeric = parseNumeric(value);
    if (!Number.isFinite(numeric)) return NaN;
    if (driver.impact === "negative") return Math.abs(numeric);
    if (driver.kind === "percent" && Math.abs(numeric) > 0 && Math.abs(numeric) <= 1) {
        return numeric * 100;
    }
    return numeric;
}

function getTemplatePart(driver) {
    if (isSalesVolumeDriver(driver)) return "销量";
    if (isUnitRevenueDriver(driver)) return "变动收入";
    if (isUnitVariableCostDriver(driver)) return "变动成本";
    if (driver.group === "fixedDeduction") return "固定扣减";
    if (driver.group === "profitAddition") return "利润贡献";
    return "其他";
}

function getTemplateBasis(driver) {
    if (driver.kind === "volume") return "总量";
    return "总额";
}

function getTemplateName(driver) {
    const names = {
        unitNetRevenue: "净收入总额",
        unitMaterialCost: "材料成本总额",
        unitVariableManufacturingCost: "变动制造费用总额",
        unitVariableSalesCost: "变动销售费用总额"
    };
    return names[driver.key] || driver.name;
}

function getTemplateUnit(driver) {
    if (driver.kind === "unitAmount") return "亿元";
    return driver.unit;
}

function getTemplateDisplayValue(driver, value) {
    if (driver.kind !== "unitAmount") return value;
    const salesVolume = Number(AppState.baseAssumptions.salesVolume || 0);
    if (!Number.isFinite(salesVolume) || salesVolume <= 0) return 0;
    return round(Number(value || 0) * salesVolume, 2);
}

function getRowNumber(row, fallbackIndex) {
    const value = parseNumeric(getCell(row, ["序号", "No", "Line", "行号"]));
    if (Number.isFinite(value) && value > 0) return Math.round(value);
    return fallbackIndex + 1;
}

function getImportedName(row) {
    return String(getCell(row, ["名称", "Name", "变量", "变量名称", "科目"]) || "").trim();
}

function getImportedPart(row) {
    return String(getCell(row, ["部分", "分类", "类型", "科目分类", "Part", "Category"]) || "").trim();
}

function getImportedBasis(row) {
    return String(getCell(row, ["口径", "数据口径", "填写口径", "Basis"]) || "").trim();
}

function getImportedUnit(row) {
    return String(getCell(row, ["单位", "Unit"]) || "").trim();
}

function normalizeAmountUnit(value, unit) {
    if (!Number.isFinite(value)) return NaN;
    const unitKey = canonical(unit);
    if (unitKey.includes("百万元")) return value / 100;
    if (unitKey.includes("万元")) return value / 10000;
    return value;
}

function isTotalBasisRow(row, driver) {
    if (driver.kind !== "unitAmount") return false;
    const basis = canonical(getImportedBasis(row));
    const unit = canonical(getImportedUnit(row));
    return basis.includes("总") || basis.includes("合计") || unit.includes("亿元") || unit.includes("百万元");
}

function normalizeImportedDriverValue(driver, row, value, salesVolume) {
    const numeric = normalizeImportedValue(driver, value);
    if (!Number.isFinite(numeric)) return NaN;
    if (!isTotalBasisRow(row, driver)) return numeric;
    const amountInYi = normalizeAmountUnit(numeric, getImportedUnit(row));
    if (!Number.isFinite(amountInYi) || salesVolume <= 0) return NaN;
    return amountInYi / salesVolume;
}

function makeCustomKey(name, index, usedKeys) {
    const safeName = canonical(name).replace(/[^a-z0-9]/g, "").slice(0, 20);
    let key = `custom_${index + 1}${safeName ? `_${safeName}` : ""}`;
    let suffix = 2;
    while (usedKeys.has(key)) {
        key = `custom_${index + 1}_${suffix}`;
        suffix++;
    }
    return key;
}

function inferCustomDriver(row, index, usedKeys) {
    const name = getImportedName(row) || `新增科目 ${index + 1}`;
    const part = canonical(getImportedPart(row));
    const basis = canonical(getImportedBasis(row));
    const unit = getImportedUnit(row);
    const nameKey = canonical(name);

    if (part.includes("销量")) {
        return null;
    }

    const isRevenue = part.includes("收入") || part.includes("售价") || nameKey.includes("收入") || nameKey.includes("售价");
    const isVariable = part.includes("变动") || part.includes("边际") || basis.includes("单车") || unit.includes("万元/辆") || unit.includes("万元/台");
    const isProfitAddition = part.includes("贡献") || part.includes("加项") || nameKey.includes("利润") || nameKey.includes("收益");
    const isFixed = part.includes("固定") || part.includes("扣减") || part.includes("费用") || nameKey.includes("费用") || nameKey.includes("税");

    if (isVariable || isRevenue) {
        return {
            key: makeCustomKey(name, index, usedKeys),
            name,
            aliases: [name],
            unit: "万元/辆",
            kind: "unitAmount",
            group: "volume",
            step: 0.1,
            decimals: 2,
            defaultValue: 0,
            defaultRange: 0,
            impact: isRevenue ? "positive" : "negative",
            description: name
        };
    }

    return {
        key: makeCustomKey(name, index, usedKeys),
        name,
        aliases: [name],
        unit: unit || "亿元",
        kind: "amount",
        group: isProfitAddition && !isFixed ? "profitAddition" : "fixedDeduction",
        step: 1,
        defaultValue: 0,
        defaultRange: 0,
        impact: isProfitAddition && !isFixed ? "positive" : "negative",
        description: name
    };
}

function refreshInputValues() {
    document.getElementById("metric-select").value = AppState.metric;
    document.getElementById("unit-select").value = AppState.displayUnit;
    document.getElementById("x-driver-select").value = AppState.xDriver;
    document.getElementById("y-driver-select").value = AppState.yDriver;
    document.getElementById("matrix-steps").value = AppState.matrixSteps;
    document.getElementById("target-profit-input").value = AppState.targetProfit ?? "";
    refreshAdjustmentDisplay();
}

function paintSliderFill(slider, value) {
    const clamped = clampNumber(Number(value) || 0, SLIDER_MIN, SLIDER_MAX);
    const position = ((clamped - SLIDER_MIN) / (SLIDER_MAX - SLIDER_MIN)) * 100;
    slider.style.setProperty("--fill-from", `${Math.min(50, position)}%`);
    slider.style.setProperty("--fill-to", `${Math.max(50, position)}%`);
    slider.classList.toggle("is-negative", Number(value) < 0);
    slider.classList.toggle("is-beyond", Number(value) < SLIDER_MIN || Number(value) > SLIDER_MAX);
}

function refreshAdjustmentDisplay() {
    DRIVER_DEFINITIONS.forEach((driver) => {
        const adjustment = round(AppState.adjustments[driver.key] || 0, 1);
        document.querySelectorAll(`.adjustment-input[data-key="${driver.key}"]`).forEach((input) => {
            input.value = adjustment;
            if (input.type === "range") paintSliderFill(input, adjustment);
        });
        const label = document.getElementById(`adjustment-label-${driver.key}`);
        if (label) label.textContent = formatSignedPercent(adjustment, 1);
        const current = document.getElementById(`adjustment-current-${driver.key}`);
        if (current) current.textContent = formatDriverAnalysisValue(driver.key, AppState.assumptions[driver.key]);
    });
}

function renderAll() {
    AppState.assumptions = getAdjustedAssumptions();
    const result = computeModel(AppState.assumptions);
    const baseResult = computeModel(AppState.baseAssumptions);
    refreshAdjustmentDisplay();
    renderMetrics(result, baseResult);
    renderTornadoChart();
    renderTargetProfitChart(result);
    renderMatrixChart();
    renderWaterfallCharts(result);
}

function renderMetrics(result, baseResult) {
    const cards = [
        {
            label: "销量",
            value: formatVolume(result.salesVolume, 1),
            tone: "blue",
            ...metricComparisonMeta(result.salesVolume, baseResult.salesVolume)
        },
        {
            label: "单车净收入",
            value: formatUnitAmount(result.unitNetRevenue, 2),
            tone: "orange",
            ...metricComparisonMeta(result.unitNetRevenue, baseResult.unitNetRevenue)
        },
        {
            label: "净收入总额",
            value: formatAmount(result.netRevenue, 1),
            tone: "orange",
            ...metricComparisonMeta(result.netRevenue, baseResult.netRevenue)
        },
        {
            label: "边际总额",
            value: formatAmount(result.contributionMargin, 1),
            tone: "green",
            ...metricComparisonMeta(result.contributionMargin, baseResult.contributionMargin)
        },
        {
            label: "单车边际",
            value: formatUnitAmount(result.unitContributionMargin, 2),
            tone: "green",
            ...metricComparisonMeta(result.unitContributionMargin, baseResult.unitContributionMargin)
        },
        {
            label: "利润总额",
            value: formatAmount(result.profit, 1),
            tone: "orange",
            ...metricComparisonMeta(result.profit, baseResult.profit)
        }
    ];

    document.getElementById("metrics-grid").innerHTML = cards.map((card) => `
        <article class="metric-card metric-${card.tone}">
            <div class="metric-topline">
                <div class="metric-label">${card.label}</div>
                <span class="metric-status ${card.deltaClass}">${card.status}</span>
            </div>
            <div class="metric-value">${card.value}</div>
            <div class="metric-sub">
                <span class="metric-sub-label">较现状</span>
                <strong class="${card.deltaClass}">${card.deltaText}</strong>
            </div>
        </article>
    `).join("");
}

function renderTornadoChart() {
    if (typeof Plotly === "undefined") return;
    const rows = calculateSensitivityRows().reverse();
    const compact = isCompactViewport();
    const chartHeight = Math.max(compact ? 480 : 440, rows.length * (compact ? 30 : 34) + (compact ? 90 : 110));
    const metricLabel = METRIC_DEFINITIONS.profit.label;

    renderAccessiblePlot("tornado-chart", [
        {
            x: rows.map((row) => row.lowDelta),
            y: rows.map((row) => row.name),
            type: "bar",
            orientation: "h",
            name: "下调 10%",
            marker: { color: "rgba(182, 95, 85, 0.78)" },
            hovertemplate: "%{hovertext}<extra></extra>",
            hovertext: rows.map((row) => `${row.name}<br>当前调整值：${formatDriverAnalysisValue(row.key, AppState.assumptions[row.key])}<br>下调 10%：${formatDriverAnalysisValue(row.key, row.lowValue)}<br>${metricLabel}：${formatMetric(row.lowMetric, "profit")}`)
        },
        {
            x: rows.map((row) => row.highDelta),
            y: rows.map((row) => row.name),
            type: "bar",
            orientation: "h",
            name: "上调 10%",
            marker: { color: "rgba(120, 140, 93, 0.82)" },
            hovertemplate: "%{hovertext}<extra></extra>",
            hovertext: rows.map((row) => `${row.name}<br>当前调整值：${formatDriverAnalysisValue(row.key, AppState.assumptions[row.key])}<br>上调 10%：${formatDriverAnalysisValue(row.key, row.highValue)}<br>${metricLabel}：${formatMetric(row.highMetric, "profit")}`)
        }
    ], getLockedPlotLayout({
        height: chartHeight,
        margin: { l: compact ? 92 : 126, r: compact ? 8 : 28, t: compact ? 16 : 24, b: compact ? 34 : 46 },
        barmode: "overlay",
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: getPlotFont(),
        legend: { orientation: "h", y: compact ? 1.04 : 1.08, x: 0 },
        xaxis: {
            title: compact ? "" : "上下波动 10% 对利润总额的影响",
            zeroline: true,
            zerolinecolor: "#141413",
            gridcolor: "#ece8de",
            tickfont: { size: compact ? 9 : 11 }
        },
        yaxis: { automargin: true, tickfont: { size: compact ? 9 : 11 } }
    }), getPlotConfig());
}

function calculateTargetProfitData(result) {
    const currentVolume = Number(result.salesVolume || 0);
    const unitContributionMargin = Number(result.unitContributionMargin || 0);
    const fixedPartNet = Number(result.fixedPartNet || 0);
    const rawTargetProfit = AppState.targetProfit;
    const targetProfit = Number(rawTargetProfit);
    const hasTargetProfit = rawTargetProfit !== null && rawTargetProfit !== undefined && Number.isFinite(targetProfit);
    const hasRequiredVolume = hasTargetProfit && unitContributionMargin > 0;
    const requiredVolume = hasRequiredVolume ? Math.max(0, (fixedPartNet + targetProfit) / unitContributionMargin) : null;
    const maxVolume = Math.max(
        10,
        currentVolume * 1.35,
        (requiredVolume || 0) * 1.35,
        currentVolume + 10
    );
    const steps = 28;
    const volumes = Array.from({ length: steps }, (_, index) => maxVolume * (index / (steps - 1)));
    const profits = volumes.map((volume) => volume * unitContributionMargin - fixedPartNet);

    return {
        currentVolume,
        currentProfit: result.profit,
        unitContributionMargin,
        fixedPartNet,
        targetProfit,
        hasTargetProfit,
        hasRequiredVolume,
        requiredVolume,
        maxVolume,
        volumes,
        profits
    };
}

function renderTargetProfitChart(result) {
    if (typeof Plotly === "undefined") return;
    const compact = isCompactViewport();
    const data = calculateTargetProfitData(result);
    const traces = [
        {
            x: data.volumes,
            y: data.profits.map(toDisplayAmount),
            type: "scatter",
            mode: "lines",
            name: "利润曲线",
            line: { color: "#5c8fba", width: 3 },
            hovertemplate: `销量：%{x:.1f} 万辆<br>利润：%{customdata}<extra></extra>`,
            customdata: data.profits.map((value) => formatAmount(value, 1))
        },
        {
            x: [data.currentVolume],
            y: [toDisplayAmount(data.currentProfit)],
            type: "scatter",
            mode: "markers",
            name: "当前销量",
            marker: { color: "#d97757", size: compact ? 9 : 11 },
            hovertemplate: `当前销量：%{x:.1f} 万辆<br>利润：${formatAmount(data.currentProfit, 1)}<extra></extra>`
        }
    ];
    const shapes = [
        {
            type: "line",
            x0: 0,
            x1: data.maxVolume,
            y0: 0,
            y1: 0,
            line: { color: "#141413", width: 1, dash: "dot" }
        }
    ];
    const annotations = [];
    const labelTargetOnRight = data.hasRequiredVolume && data.requiredVolume >= data.currentVolume;
    const labelPointsClose = data.hasRequiredVolume && Math.abs(data.requiredVolume - data.currentVolume) < data.maxVolume * 0.18;
    const labelHorizontalOffset = compact
        ? (labelPointsClose ? 38 : 24)
        : (labelPointsClose ? 92 : 56);
    const labelVerticalOffset = compact
        ? (labelPointsClose ? 48 : 32)
        : (labelPointsClose ? 72 : 44);
    annotations.push({
        x: data.currentVolume,
        y: toDisplayAmount(data.currentProfit),
        text: compact ? `当前<br>${formatNumber(data.currentVolume, 1)}` : `当前<br>${formatVolume(data.currentVolume, 1)}`,
        align: "center",
        showarrow: true,
        arrowhead: 2,
        arrowsize: 0.8,
        arrowwidth: 1,
        arrowcolor: "#d97757",
        ax: labelTargetOnRight ? -labelHorizontalOffset : labelHorizontalOffset,
        ay: labelVerticalOffset,
        font: { size: compact ? 10 : 11, color: "#141413" },
        bgcolor: "rgba(255,250,245,0.94)",
        bordercolor: "rgba(217,119,87,0.36)",
        borderpad: 4
    });

    if (data.hasRequiredVolume) {
        traces.push({
            x: [data.requiredVolume],
            y: [toDisplayAmount(data.targetProfit)],
            type: "scatter",
            mode: "markers",
            name: "目标销量",
            marker: { color: "#788c5d", size: compact ? 9 : 11, symbol: "diamond" },
            hovertemplate: `目标销量：%{x:.1f} 万辆<br>目标利润：${formatAmount(data.targetProfit, 1)}<extra></extra>`
        });
        shapes.push({
            type: "line",
            x0: 0,
            x1: data.maxVolume,
            y0: toDisplayAmount(data.targetProfit),
            y1: toDisplayAmount(data.targetProfit),
            line: { color: "#788c5d", width: 1, dash: "dash" }
        });
        shapes.push({
            type: "line",
            x0: data.requiredVolume,
            x1: data.requiredVolume,
            yref: "paper",
            y0: 0,
            y1: 1,
            line: { color: "#788c5d", width: 1, dash: "dash" }
        });
        annotations.push({
            x: data.requiredVolume,
            y: toDisplayAmount(data.targetProfit),
            text: compact ? `目标<br>${formatNumber(data.requiredVolume, 1)}` : `目标<br>${formatVolume(data.requiredVolume, 1)}`,
            align: "center",
            showarrow: true,
            arrowhead: 2,
            arrowsize: 0.8,
            arrowwidth: 1,
            arrowcolor: "#788c5d",
            ax: labelTargetOnRight ? labelHorizontalOffset : -labelHorizontalOffset,
            ay: -labelVerticalOffset,
            font: { size: compact ? 10 : 11, color: "#50613a" },
            bgcolor: "rgba(255,250,245,0.94)",
            bordercolor: "rgba(120,140,93,0.38)",
            borderpad: 4
        });
    } else if (!data.hasTargetProfit) {
        annotations.push({
            x: 0.5,
            y: 0.5,
            xref: "paper",
            yref: "paper",
            text: "请在左侧输入目标利润",
            showarrow: false,
            font: { size: compact ? 11 : 12, color: "#747168" },
            bgcolor: "rgba(255,250,245,0.9)",
            bordercolor: "#e8e6dc",
            borderpad: 8
        });
    } else {
        annotations.push({
            x: 0.5,
            y: 0.5,
            xref: "paper",
            yref: "paper",
            text: "当前单车边际不为正，无法计算目标销量",
            showarrow: false,
            font: { size: compact ? 11 : 12, color: "#b65f55" },
            bgcolor: "rgba(255,250,245,0.9)",
            bordercolor: "#e8e6dc",
            borderpad: 8
        });
    }

    renderAccessiblePlot("target-profit-chart", traces, getLockedPlotLayout({
        height: compact ? 360 : 420,
        margin: { l: compact ? 42 : 58, r: compact ? 8 : 22, t: compact ? 18 : 26, b: compact ? 50 : 58 },
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: getPlotFont(),
        shapes,
        annotations,
        legend: { orientation: "h", y: compact ? 1.05 : 1.08, x: 0 },
        xaxis: {
            title: "销量（万辆）",
            gridcolor: "#ece8de",
            zeroline: false,
            tickfont: { size: compact ? 9 : 11 }
        },
        yaxis: {
            title: getDisplayAmountUnit(),
            gridcolor: "#ece8de",
            zeroline: false,
            tickfont: { size: compact ? 9 : 11 }
        }
    }), getPlotConfig());
}

function renderMatrixChart() {
    if (typeof Plotly === "undefined") return;
    const compact = isCompactViewport();
    const matrix = createMatrixData();
    const xLabels = matrix.xValues.map((value) => formatDriverAxisValue(matrix.xKey, value));
    const yLabels = matrix.yValues.map((value) => formatDriverAxisValue(matrix.yKey, value));
    const xIndexes = matrix.xValues.map((_, index) => index);
    const yIndexes = matrix.yValues.map((_, index) => index);
    const cellText = matrix.z.map((row) => row.map((value) => formatMetricCellValue(value)));
    // Values are generated symmetrically around the current assumption, so the centre cell is "now".
    const currentX = Math.floor(xIndexes.length / 2);
    const currentY = Math.floor(yIndexes.length / 2);
    const hoverValues = matrix.z.map((row, rowIndex) => row.map((value, columnIndex) => [
        xLabels[columnIndex],
        yLabels[rowIndex],
        formatMetric(value)
    ]));

    renderAccessiblePlot("matrix-chart", [
        {
            x: xIndexes,
            y: yIndexes,
            z: matrix.z,
            text: cellText,
            customdata: hoverValues,
            type: "heatmap",
            texttemplate: "%{text}",
            textfont: { family: getPlotFont().family, size: compact ? 8 : 10, color: "#141413" },
            colorscale: [
                [0, "#f0c5bd"],
                [0.5, "#fffaf5"],
                [1, "#bfd7e9"]
            ],
            showscale: !compact,
            hovertemplate: `${driverByKey[matrix.xKey].name}: %{customdata[0]}<br>${driverByKey[matrix.yKey].name}: %{customdata[1]}<br>${getMetricDefinition().label}: %{customdata[2]}<extra></extra>`,
            colorbar: {
                title: getMetricDefinition().label,
                thickness: 14
            }
        }
    ], getLockedPlotLayout({
        margin: { l: compact ? 48 : 78, r: compact ? 8 : 64, t: compact ? 18 : 28, b: compact ? 58 : 76 },
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: getPlotFont(),
        shapes: [{
            type: "rect",
            xref: "x",
            yref: "y",
            x0: currentX - 0.5,
            x1: currentX + 0.5,
            y0: currentY - 0.5,
            y1: currentY + 0.5,
            line: { color: "#141413", width: 2 },
            fillcolor: "rgba(0,0,0,0)"
        }],
        xaxis: {
            title: `${driverByKey[matrix.xKey].name}（${driverByKey[matrix.xKey].unit}）`,
            tickmode: "array",
            tickvals: xIndexes,
            ticktext: xLabels,
            tickangle: compact ? -18 : -28,
            tickfont: { size: compact ? 9 : 11 },
            range: [-0.5, xIndexes.length - 0.5],
            automargin: true
        },
        yaxis: {
            title: `${driverByKey[matrix.yKey].name}（${driverByKey[matrix.yKey].unit}）`,
            tickmode: "array",
            tickvals: yIndexes,
            ticktext: yLabels,
            range: [-0.5, yIndexes.length - 0.5],
            automargin: true,
            tickfont: { size: compact ? 9 : 11 }
        }
    }), getPlotConfig());
}

function toDisplayAmount(value) {
    return AppState.displayUnit === "百万" ? value * 100 : value;
}

function getDisplayAmountUnit() {
    return AppState.displayUnit === "百万" ? "百万元" : "亿元";
}

function getDriverTotalAmount(result, driver) {
    if (driver.kind === "unitAmount") return result.salesVolume * Number(result[driver.key] || 0);
    return Number(result[driver.key] || 0);
}

function hasWaterfallValue(result, driver) {
    return Math.abs(getDriverTotalAmount(result, driver)) > 1e-9;
}

function renderWaterfallCharts(result) {
    if (typeof Plotly === "undefined") return;
    const variableCostDrivers = getDriversBy(isUnitVariableCostDriver).filter((driver) => hasWaterfallValue(result, driver));
    const fixedDeductionDrivers = getDriversBy((driver) => driver.group === "fixedDeduction").filter((driver) => hasWaterfallValue(result, driver));
    const profitAdditionDrivers = getDriversBy((driver) => driver.group === "profitAddition").filter((driver) => hasWaterfallValue(result, driver));

    renderWaterfallChart("margin-bridge-chart", {
        labels: [
            "净收入",
            ...variableCostDrivers.map((driver) => driver.name),
            "边际"
        ],
        values: [
            result.netRevenue,
            ...variableCostDrivers.map((driver) => -getDriverTotalAmount(result, driver)),
            result.contributionMargin
        ],
        measures: [
            "absolute",
            ...variableCostDrivers.map(() => "relative"),
            "total"
        ],
        bottomMargin: 76,
        tickAngle: -24,
        height: 340
    });

    renderWaterfallChart("profit-bridge-chart", {
        labels: [
            "边际",
            ...fixedDeductionDrivers.map((driver) => driver.name),
            ...profitAdditionDrivers.map((driver) => driver.name),
            "利润总额"
        ],
        values: [
            result.contributionMargin,
            ...fixedDeductionDrivers.map((driver) => -getDriverTotalAmount(result, driver)),
            ...profitAdditionDrivers.map((driver) => getDriverTotalAmount(result, driver)),
            result.profit
        ],
        measures: [
            "absolute",
            ...fixedDeductionDrivers.map(() => "relative"),
            ...profitAdditionDrivers.map(() => "relative"),
            "total"
        ],
        bottomMargin: 112,
        leftMargin: 66,
        rightMargin: 42,
        topMargin: 52,
        tickAngle: -18,
        height: 450
    });
}

function renderWaterfallChart(targetId, options) {
    const compact = isCompactViewport();
    const labels = options.labels;
    const values = options.values.map(toDisplayAmount);
    const textLabels = options.values.map((value, index) => (
        options.measures[index] === "relative"
            ? formatSignedAmount(value, 1)
            : formatAmount(value, 1)
    ));
    const hoverTexts = options.labels.map((label, index) => (
        `${label}<br>${formatAmount(options.values[index], 1)}`
    ));

    renderAccessiblePlot(targetId, [
        {
            type: "waterfall",
            orientation: "v",
            measure: options.measures,
            x: labels,
            y: values,
            text: textLabels,
            textposition: compact ? "none" : "outside",
            textfont: { family: getPlotFont().family, size: compact ? 9 : 11, color: "#141413" },
            cliponaxis: false,
            connector: { line: { color: "#cfcabe" } },
            increasing: { marker: { color: "#788c5d" } },
            decreasing: { marker: { color: "#b65f55" } },
            totals: { marker: { color: "#5c8fba" } },
            hovertemplate: "%{hovertext}<extra></extra>",
            hovertext: hoverTexts
        }
    ], getLockedPlotLayout({
        height: compact ? Math.max(options.height, 360) : options.height,
        margin: {
            l: compact ? 42 : options.leftMargin ?? 58,
            r: compact ? 8 : options.rightMargin ?? 32,
            t: compact ? 24 : options.topMargin ?? 42,
            b: compact ? 86 : options.bottomMargin
        },
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: getPlotFont(),
        yaxis: {
            title: getDisplayAmountUnit(),
            gridcolor: "#ece8de"
        },
        xaxis: {
            tickangle: compact ? -30 : options.tickAngle,
            automargin: true,
            tickfont: { size: compact ? 9 : 11 }
        }
    }), getPlotConfig());
}

function resetModel() {
    DRIVER_DEFINITIONS = cloneBaseDriverDefinitions();
    refreshDriverIndex();
    AppState.baseAssumptions = getDefaultAssumptions();
    AppState.adjustments = getDefaultAdjustments();
    AppState.assumptions = getAdjustedAssumptions();
    AppState.metric = "profit";
    AppState.displayUnit = "亿";
    AppState.xDriver = "salesVolume";
    AppState.yDriver = "unitMaterialCost";
    AppState.matrixSteps = 7;
    AppState.targetProfit = 300;
    renderControlInputs();
    refreshInputValues();
    renderAll();
}

function isMobileSidebarViewport() {
    return isFinanceWorkbenchMobileViewport();
}

function toggleSidebar(open) {
    const root = document.getElementById("sensitivity-tool-root");
    const sidebar = document.getElementById("sidebar");
    const expand = document.getElementById("sidebar-expand");
    const toggle = document.getElementById("sidebar-toggle");
    sidebar.classList.toggle("collapsed", !open);
    root?.classList.toggle("sidebar-open", open && isMobileSidebarViewport());
    expand.style.display = open ? "none" : "inline-flex";
    expand.setAttribute("aria-expanded", String(open));
    toggle?.setAttribute("aria-expanded", String(open));
    schedulePlotResize();
}

function initResponsiveSidebar() {
    if (typeof window === "undefined") return;
    const media = window.matchMedia(FINANCE_WORKBENCH_MOBILE_QUERY);
    toggleSidebar(!media.matches);
    lifecycle.listen(media, "change", (event) => toggleSidebar(!event.matches));
}

function resizePlotlyCharts() {
    if (typeof Plotly === "undefined") return;
    document.querySelectorAll(".sensitivity-tool .js-plotly-plot").forEach((plot) => {
        Plotly.Plots.resize(plot);
    });
}

function schedulePlotResize() {
    if (typeof window === "undefined") return;
    lifecycle.frame(resizePlotlyCharts);
    lifecycle.timeout(resizePlotlyCharts, 280);
}

function initChartResizeObserver() {
    if (typeof window === "undefined") return;
    const mainContent = document.querySelector(".sensitivity-tool .main-content");
    if (mainContent && typeof ResizeObserver !== "undefined") {
        const observer = lifecycle.observe(new ResizeObserver(schedulePlotResize));
        observer.observe(mainContent);
    }
    lifecycle.listen(window, "resize", schedulePlotResize);
}

function showMessage(type, text) {
    const area = document.getElementById("message-area");
    if (!area) return;
    const message = document.createElement("div");
    message.className = `message ${type}`;
    message.textContent = text;
    area.replaceChildren(message);
    window.clearTimeout(showMessage.timer);
    if (type !== "error") {
        showMessage.timer = lifecycle.timeout(() => {
            area.replaceChildren();
        }, 3200);
    }
}

function getTemplateRows() {
    return DRIVER_DEFINITIONS.map((driver, index) => {
        const value = AppState.baseAssumptions[driver.key] ?? driver.defaultValue;
        return {
            "序号": index + 1,
            "部分": getTemplatePart(driver),
            "名称": getTemplateName(driver),
            "口径": getTemplateBasis(driver),
            "基准值": getTemplateDisplayValue(driver, driver.impact === "negative" && value ? -value : value),
            "单位": getTemplateUnit(driver)
        };
    });
}

const SENSITIVITY_TEMPLATE_HEADERS = ["序号", "部分", "名称", "口径", "基准值", "单位"];

function getSensitivityTemplateInstructions() {
    return [
        ["项目", "说明"],
        ["数据表", "“敏感性假设”工作表第1行是表头，第2行开始填写假设科目。"],
        ["序号", "用于识别已有科目；修改名称时请保留原序号。"],
        ["部分", "可填写销量、变动收入、变动成本、固定扣减、利润贡献；新增行按该列进入模型。"],
        ["名称", "图表和控制台显示的科目名称，可以改成真实业务名称。"],
        ["口径", "销量填总量；其余边际以上科目填总额，系统按销量反算单车。"],
        ["基准值", "填写现状底稿的数值；销量使用统一体量单位，金额默认使用亿元总额。"],
        ["正负号", "收入和利润贡献通常填正数；成本和固定扣减填负数；0 是有效数值。"]
    ];
}

function getSensitivityFieldDictionary() {
    return [
        ["字段", "字段类型", "必填", "单位或格式", "正负号", "聚合方式", "说明"],
        ["序号", "标识", "是", "正整数", "正数", "不汇总", "已有科目的稳定识别号。"],
        ["部分", "分类", "是", "文本", "-", "分组", "决定科目进入销量、收入、成本、固定扣减或利润贡献。"],
        ["名称", "科目", "是", "文本", "-", "分组", "页面显示名称。"],
        ["口径", "计算口径", "是", "总量或总额", "-", "不汇总", "说明基准值按总量、总额或单车填写。"],
        ["基准值", "假设", "是", "数值", "按科目性质", "按科目计算", "现状基准假设。"],
        ["单位", "说明", "是", "文本", "-", "不汇总", "万辆、亿元或万元/辆等显示单位。"]
    ];
}

function downloadTemplate(format) {
    const rows = getTemplateRows();
    if (format === "xlsx" && typeof XLSX !== "undefined") {
        const workbook = XLSX.utils.book_new();
        const worksheet = createTemplateDataSheet(XLSX, rows, SENSITIVITY_TEMPLATE_HEADERS);
        const readme = createTemplateInfoSheet(XLSX, getSensitivityTemplateInstructions(), { widths: [18, 88] });
        const dictionary = createTemplateInfoSheet(
            XLSX,
            getSensitivityFieldDictionary(),
            { widths: [18, 14, 10, 22, 16, 18, 56] }
        );
        XLSX.utils.book_append_sheet(workbook, worksheet, "敏感性假设");
        XLSX.utils.book_append_sheet(workbook, readme, "填表说明");
        XLSX.utils.book_append_sheet(workbook, dictionary, "字段字典");
        XLSX.writeFile(workbook, "利润敏感性分析模板.xlsx");
        return;
    }

    downloadBlob(
        new Blob(["\uFEFF" + toCsv(rows)], { type: "text/csv;charset=utf-8;" }),
        "利润敏感性分析模板.csv"
    );
}

function toCsv(rows) {
    if (!rows.length) return "";
    const headers = Object.keys(rows[0]);
    const body = rows.map((row) => headers.map((header) => escapeCsv(row[header])).join(","));
    return [headers.join(","), ...body].join("\r\n");
}

function escapeCsv(value) {
    const text = String(value ?? "");
    if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function getPlotFont() {
    return {
        family: "PingFang SC, Microsoft YaHei, Helvetica Neue, Arial, sans-serif",
        color: "#141413",
        size: isCompactViewport() ? 10 : 12
    };
}

function getPlotConfig() {
    return {
        responsive: true,
        displayModeBar: false,
        displaylogo: false,
        scrollZoom: false,
        doubleClick: false,
        editable: false,
        staticPlot: false
    };
}

function getLockedPlotLayout(layout) {
    return {
        ...layout,
        dragmode: false,
        clickmode: "none",
        legend: {
            ...(layout.legend || {}),
            itemclick: false,
            itemdoubleclick: false
        },
        xaxis: {
            ...(layout.xaxis || {}),
            fixedrange: true
        },
        yaxis: {
            ...(layout.yaxis || {}),
            fixedrange: true
        }
    };
}

if (typeof window !== "undefined") {
    window.ProfitBridgeSensitivity = { initApp, dispose };
}

function dispose() {
    lifecycle.dispose();
    const root = document.getElementById("sensitivity-tool-root");
    clearFinanceEngineBindingMarkers(root);
    if (root) delete root.dataset.initialized;
    document.querySelectorAll(".sensitivity-tool .js-plotly-plot").forEach((plot) => {
        if (typeof Plotly !== "undefined") Plotly.purge(plot);
    });
}

const sensitivityModelApi = {
    DRIVER_DEFINITIONS,
    METRIC_DEFINITIONS,
    getDefaultAssumptions,
    computeModel,
    getTemplateRows,
    sanitizeAssumptions,
    sequenceAround,
    parseCsv,
    normalizeImportedValue,
    getPlotConfig,
    getLockedPlotLayout,
    initApp,
    dispose
};

if (typeof module !== "undefined" && module.exports) {
    module.exports = sensitivityModelApi;
}

export default sensitivityModelApi;
