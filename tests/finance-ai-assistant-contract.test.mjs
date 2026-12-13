import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  buildFinanceAIExplanationPrompt,
  buildFinanceAIPlanningContext,
  buildPlanningSchema,
  compactExplanationFacts,
} from "../src/lib/finance-ai/context.ts";
import { buildDirectChartSpec } from "../src/lib/finance/charts/index.ts";
import { filterTableValueBySearchText } from "../src/components/finance/financeAIDetailTableFilters.ts";
import { POST } from "../src/app/api/tools/finance-ai-assistant/route.ts";
import { POST as POSTAccess } from "../src/app/api/private-tool-access/route.ts";
import { resetRateLimitForTests } from "../src/lib/security/rate-limit.ts";
import { readRouteStylesheets } from "./helpers/site-stylesheets.mjs";

process.env.PRIVATE_TOOL_ACCESS_KEY = "test-private-tool-access-key";
process.env.PRIVATE_TOOL_TOKEN_SECRET = "test-private-tool-token-secret";

test.beforeEach(resetRateLimitForTests);

async function readProjectFile(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

function makeSchema(overrides = {}) {
  const base = {
    headers: ["月份", "国家", "销量", "边际"],
    monthColumn: "月份",
    salesColumn: "销量",
    dimensionColumns: ["国家"],
    totalMetrics: [{ kind: "total", name: "边际", column: "边际" }],
    unitMetrics: [{ kind: "unit", name: "单车边际", numeratorColumn: "边际", denominatorColumn: "销量" }],
    excludedMetricColumns: [],
    requiredIssues: [],
    profile: {
      rowCount: 3,
      periods: [
        { key: "2026-02", label: "2026年2月", sort: 24314 },
        { key: "2026-03", label: "2026年3月", sort: 24315 },
      ],
      dimensionValueCounts: { "国家": 2 },
    },
  };

  return {
    ...base,
    ...overrides,
    profile: {
      ...base.profile,
      ...(overrides.profile ?? {}),
    },
  };
}

function makeRequest(body) {
  return new Request("https://yinpengtao.cn/api/tools/finance-ai-assistant", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

async function withMockedProvider(handler, content) {
  const originalFetch = global.fetch;
  const originalEnv = {
    AI_PRIMARY_API_KEY: process.env.AI_PRIMARY_API_KEY,
    AI_PRIMARY_API_URL: process.env.AI_PRIMARY_API_URL,
    AI_PRIMARY_MODEL: process.env.AI_PRIMARY_MODEL,
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
    DEEPSEEK_API_URL: process.env.DEEPSEEK_API_URL,
  };
  const calls = [];

  process.env.AI_PRIMARY_API_KEY = "test-primary-key";
  process.env.AI_PRIMARY_API_URL = "https://api.dstopology.com";
  process.env.AI_PRIMARY_MODEL = "";
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_API_URL = "";
  global.fetch = async (_url, init) => {
    calls.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(JSON.stringify({
      choices: [{ message: { content: typeof content === "function" ? content(calls) : content } }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    return await handler(calls);
  } finally {
    global.fetch = originalFetch;
    Object.entries(originalEnv).forEach(([key, value]) => {
      if (typeof value === "undefined") {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    });
  }
}

test("finance AI assistant API exposes planning and explanation responsibilities", async () => {
  const route = await readProjectFile("src/app/api/tools/finance-ai-assistant/route.ts");
  const providerHelper = await readProjectFile("src/lib/ai/callProvider.ts");
  const context = await readProjectFile("src/lib/finance-ai/context.ts");
  const packageJson = await readProjectFile("package.json");

  assert.match(route, /mode/);
  assert.match(route, /plan/);
  assert.match(route, /explain/);
  assert.match(route, /getChatProviders/);
  assert.doesNotMatch(route, /CHAT_API_KEY/);
  assert.doesNotMatch(route, /CHAT_API_URL/);
  assert.doesNotMatch(route, /CHAT_MODEL/);
  assert.doesNotMatch(route, /CHAT_MODEL_FALLBACK/);
  assert.doesNotMatch(route, /gpt-5\.2/);
  assert.doesNotMatch(route, /gpt-5\.4/);
  assert.doesNotMatch(route, /884819/);
  assert.match(providerHelper, /response_format/);
  assert.match(route, /callFirstConfiguredChatProvider/);
  assert.match(route, /UNSUPPORTED_DIRECT_WORKBOOK_MODES/);
  assert.doesNotMatch(route, /buildFinanceAIDirectAnalyzePrompt/);
  assert.doesNotMatch(route, /buildFinanceAIDataRequestPrompt/);
  assert.doesNotMatch(route, /buildFinanceAISelectedRowsAnalyzePrompt/);
  assert.doesNotMatch(route, /normalizeDirectAnalysis/);
  assert.doesNotMatch(route, /mode === "analyze"/);
  assert.doesNotMatch(route, /mode === "data_request"/);
  assert.doesNotMatch(route, /mode === "analyze_selection"/);
  assert.doesNotMatch(route, /safeWorkbookJson/);
  assert.match(route, /recentAssistantMessages/);
  assert.match(route, /analysisContext/);
  assert.match(route, /modules/);
  assert.match(route, /errorCode/);
  assert.match(providerHelper, /503/);
  assert.match(route, /400/);
  assert.match(route, /AI 不负责计算数字/);

  assert.match(context, /buildFinanceAIPlanningContext/);
  assert.match(context, /buildFinanceAIExplanationPrompt/);
  assert.match(context, /上传底稿/);
  assert.doesNotMatch(context, /metric_card/);
  assert.match(context, /percent_stacked_bar/);
  assert.match(context, /scatter_bubble/);
  assert.match(context, /AI 不负责计算数字/);
  assert.match(context, /图表模块会渲染在聊天消息内部/);
  assert.match(context, /最多生成 3 个模块/);
  assert.match(context, /默认使用可用期间里的最新 key/);
  assert.match(context, /月份列/);
  assert.match(context, /销量列/);
  assert.match(context, /维度字段/);
  assert.match(context, /总额指标/);
  assert.match(context, /单车指标/);
  assert.match(context, /可用期间/);
  assert.match(context, /最近问题/);
  assert.match(context, /metric_snapshot/);
  assert.match(context, /trend_chart/);
  assert.match(context, /bar_rank/);
  assert.match(context, /pareto_rank/);
  assert.match(context, /small_multiples_trend/);
  assert.match(context, /grouped_bar/);
  assert.match(context, /stacked_bar/);
  assert.match(context, /percent_stacked_bar/);
  assert.match(context, /预算.*目标.*grouped_bar|grouped_bar.*预算.*目标/);
  assert.match(context, /不要.*stacked_bar.*预算|预算.*不要.*stacked_bar/);
  assert.match(context, /heatmap/);
  assert.match(context, /scatter_bubble/);
  assert.match(context, /detail_table/);
  assert.match(context, /完整明细表/);
  assert.match(context, /超过 10 的 limit/);
  assert.match(context, /集中度|累计贡献|二八|Pareto/);
  assert.match(context, /小多图|分别趋势/);
  assert.match(context, /waterfall_bridge/);
  assert.match(context, /维度成员 \+ 维度字段/);

  assert.match(packageJson, /tests\/finance-ai-assistant-contract\.test\.mjs/);
});

test("finance AI prompts forbid inferred currency units when workbook has no explicit unit", () => {
  const schema = makeSchema();
  const state = { recentQuestions: ["西班牙边际变化如何？"], chartHistory: [] };
  const planningPrompt = buildFinanceAIPlanningContext(schema, state);
  const explanationPrompt = buildFinanceAIExplanationPrompt({
    userQuestion: "西班牙边际变化如何？",
    computedSummary: { modules: [] },
  });

  assert.match(planningPrompt, /不要根据国家、市场或地区推断币种/);
  assert.match(planningPrompt, /原始单位/);
  assert.match(explanationPrompt, /不要根据国家、市场或地区推断币种/);
  assert.match(explanationPrompt, /没有明确单位时/);
});

test("finance AI prompts and client keep internal period keys out of user-facing copy", async () => {
  const schema = makeSchema({
    profile: {
      rowCount: 2,
      periods: [
        { key: "M04", label: "四月", sort: 4 },
        { key: "M05", label: "五月", sort: 5 },
      ],
      dimensionValueCounts: { "国家": 1 },
    },
  });
  const prompt = buildFinanceAIExplanationPrompt({
    userQuestion: "五月西班牙单车边际为什么下降这么多？",
    computedSummary: {
      modules: [{
        type: "waterfall_bridge",
        request: { fromPeriod: "M04", toPeriod: "M05" },
      }],
      schema: { periods: schema.profile.periods },
    },
  });
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");

  assert.match(prompt, /用户可见月份/);
  assert.match(prompt, /不要把 M04\/M05/);
  assert.match(client, /function getPeriodDisplayLabel/);
  assert.match(client, /function getModuleTitle\(module: FinanceActionModule, schema: FinanceSchema\)/);
  assert.match(client, /getPeriodDisplayLabel\(schema, module\.fromPeriod\)/);
  assert.match(client, /getModuleTitle\(module, schema\)/);
});

test("finance AI context bounds filters and computed summaries before provider calls", () => {
  const schema = {
    headers: ["月份", "国家", "销量", "边际"],
    monthColumn: "月份",
    salesColumn: "销量",
    dimensionColumns: Array.from({ length: 40 }, (_, index) => `维度${index}`),
    totalMetrics: Array.from({ length: 40 }, (_, index) => ({ kind: "total", name: `总额指标${index}`, column: `总额指标${index}` })),
    unitMetrics: Array.from({ length: 40 }, (_, index) => ({ kind: "unit", name: `单车指标${index}`, numeratorColumn: `总额指标${index}`, denominatorColumn: "销量" })),
    excludedMetricColumns: [],
    requiredIssues: [],
    profile: {
      rowCount: 50000,
      periods: Array.from({ length: 48 }, (_, index) => ({
        key: `2026-${String((index % 12) + 1).padStart(2, "0")}`,
        label: `2026年${(index % 12) + 1}月`,
        sort: 2026 * 12 + index + 1,
      })),
      dimensionValueCounts: {},
    },
  };
  const planningPrompt = buildFinanceAIPlanningContext(schema, {
    recentQuestions: Array.from({ length: 20 }, (_, index) => `最近问题${index}`),
    recentAssistantMessages: Array.from({ length: 10 }, (_, index) => `最近助手结论${index}`),
    currentFilters: Object.fromEntries(
      Array.from({ length: 40 }, (_, fieldIndex) => [
        `维度${fieldIndex}`,
        Array.from({ length: 40 }, (_, valueIndex) => `筛选值${fieldIndex}-${valueIndex}`),
      ]),
    ),
    chartHistory: Array.from({ length: 20 }, (_, index) => ({ type: "trend_chart", title: `图表${index}` })),
    analysisContext: Array.from({ length: 20 }, (_, index) => ({
      type: "waterfall_bridge",
      title: `计算模块${index}`,
      metric: "单车边际",
      dimension: "大区",
      filters: { "大区": ["MBT"] },
      focusValues: [{ dimension: "大区", value: "MBT" }],
    })),
  });
  const explanationPrompt = buildFinanceAIExplanationPrompt({
    userQuestion: "今年 3 月巴西单车边际是多少？",
    computedSummary: {
      modules: [{ metric: "单车边际", value: 35 }],
      rawRows: Array.from({ length: 80 }, (_, index) => ({ country: `raw-secret-${index}`, amount: index })),
    },
  });

  assert.equal(planningPrompt.length < 12000, true);
  assert.match(planningPrompt, /当前筛选/);
  assert.match(planningPrompt, /最近助手结论/);
  assert.match(planningPrompt, /最近计算模块/);
  assert.match(planningPrompt, /当前上传底稿重新规划/);
  assert.match(planningPrompt, /不要因为上一轮结果没包含某个切片/);
  assert.match(planningPrompt, /另有/);
  assert.doesNotMatch(planningPrompt, /最近助手结论0/);
  assert.doesNotMatch(planningPrompt, /计算模块0/);
  assert.doesNotMatch(planningPrompt, /筛选值39-39/);
  assert.equal(explanationPrompt.length < 8000, true);
  assert.match(explanationPrompt, /聚合结果足够回答/);
  assert.match(explanationPrompt, /排名、占比、变化贡献/);
  assert.match(explanationPrompt, /不要说看不到明细/);
  assert.match(explanationPrompt, /answerItems/);
  assert.match(explanationPrompt, /不要说“只返回了前 N”/);
  assert.match(explanationPrompt, /不要把本轮没有覆盖的切片说成“看不到底稿”/);
  assert.match(explanationPrompt, /不要再手写完整 Markdown 表格/);
  assert.doesNotMatch(explanationPrompt, /已省略完整明细数组/);
  assert.doesNotMatch(explanationPrompt, /未展开/);
  assert.doesNotMatch(explanationPrompt, /截断/);
  assert.doesNotMatch(explanationPrompt, /raw-secret-79/);
});

test("finance AI explanation prompt keeps ranked contribution details visible", () => {
  const explanationPrompt = buildFinanceAIExplanationPrompt({
    userQuestion: "4 月和 3 月环比情况，哪些国家占主要比例？",
    computedSummary: {
      modules: [
        {
          type: "bar_rank",
          metric: "Sales Volume",
          dimension: "Dim_A",
          period: "M04",
          comparison: "mom",
          totalItemCount: 12,
          visibleItemCount: 2,
          items: [
            {
              label: "巴西",
              value: 143047,
              valueShare: 0.62,
              changeValue: 22547,
              changeShare: 0.48,
              rowCount: 38,
            },
            {
              label: "墨西哥",
              value: 65000,
              valueShare: 0.28,
              changeValue: 12000,
              changeShare: 0.26,
              rowCount: 19,
            },
          ],
          fullScan: {
            basis: "all_dimension_members",
            totalItemCount: 12,
            visibleItemCount: 2,
            increases: [
              { label: "巴西", value: 143047, valueShare: 0.62, changeValue: 22547, changeShare: 0.48, rowCount: 38 },
            ],
            decreases: [
              { label: "西班牙", value: 7533, valueShare: 0.053, changeValue: -3188, changeShare: -0.14, rowCount: 12 },
            ],
            largestAbsoluteChanges: [
              { label: "巴西", value: 143047, valueShare: 0.62, changeValue: 22547, changeShare: 0.48, rowCount: 38 },
              { label: "西班牙", value: 7533, valueShare: 0.053, changeValue: -3188, changeShare: -0.14, rowCount: 12 },
            ],
          },
        },
      ],
    },
  });

  assert.match(explanationPrompt, /巴西/);
  assert.match(explanationPrompt, /143047/);
  assert.match(explanationPrompt, /0\.62/);
  assert.match(explanationPrompt, /22547/);
  assert.match(explanationPrompt, /0\.48/);
  assert.match(explanationPrompt, /墨西哥/);
  assert.match(explanationPrompt, /fullScan/);
  assert.match(explanationPrompt, /all_dimension_members/);
  assert.match(explanationPrompt, /西班牙/);
  assert.match(explanationPrompt, /-3188/);
  assert.doesNotMatch(explanationPrompt, /未展开/);
  assert.doesNotMatch(explanationPrompt, /截断/);
  assert.doesNotMatch(explanationPrompt, /__truncated/);
});

test("finance AI assistant API validates provider action plans before returning them", async () => {
  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "巴西 3 月边际怎么看？",
      schema: makeSchema(),
    }));
    const payload = await response.json();

    assert.equal(response.status, 502);
    assert.equal(payload.errorCode, "provider_invalid_plan");
    assert.equal(payload.message, "AI 返回的分析计划未通过校验，请重试。");
    assert.equal(typeof payload.requestId, "string");
    assert.equal("errors" in payload, false);
  }, JSON.stringify({
    modules: [{ type: "bar_rank", metric: "不存在指标", dimension: "国家", period: "2026-03" }],
  }));
});

test("planning accepts only analytical field definitions, periods and member counts", async () => {
  const local = makeSchema({ headers: ["内部文件介绍"], excludedMetricColumns: ["保密备注"] });
  const schema = buildPlanningSchema(local);
  assert.deepEqual(Object.keys(schema.profile).sort(), ["dimensionValueCounts", "periods"]);
  assert.doesNotMatch(JSON.stringify(schema), /保密备注|内部文件介绍|headers/);
  await withMockedProvider(async (calls) => {
    const response = await POST(makeRequest({ mode: "plan", question: "3月边际", schema }));
    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    const invalid = await POST(makeRequest({
      mode: "plan", question: "3月边际", schema: { ...schema, profile: { ...schema.profile, dimensionValueCounts: { 国家: "客户甲" } } },
    }));
    assert.equal(invalid.status, 400);
    assert.equal(calls.length, 1);
  }, JSON.stringify({ modules: [{ type: "metric_snapshot", metric: "边际", period: "2026-03" }] }));
});

test("explanation facts limit large grouped results before leaving the browser", () => {
  const facts = compactExplanationFacts({
    type: "detail_table", result: { totalItemCount: 1000, items: Array.from({ length: 1000 }, (_, index) => [`客户${index}`, index]) },
  });
  assert.equal(facts.summaryIsPartial, true);
  assert.equal(facts.result.totalItemCount, 1000);
  assert.deepEqual(facts.result.items[0], ["客户0", 0]);
  assert.doesNotMatch(JSON.stringify(facts), /客户999/);
  assert.ok(JSON.stringify(facts).length < 4300);
});

test("finance AI assistant rejects unknown provider plan fields", async () => {
  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "巴西 3 月边际怎么看？",
      schema: makeSchema(),
    }));
    const payload = await response.json();

    assert.equal(response.status, 502);
    assert.equal(payload.errorCode, "provider_invalid_json");
    assert.equal("unexpectedField" in payload, false);
  }, JSON.stringify({
    modules: [{
      type: "bar_rank",
      metric: "边际",
      dimension: "国家",
      period: "2026-03",
      unexpectedField: "must not be accepted",
    }],
  }));
});

test("finance AI assistant plan mode repairs missing dimensions before surfacing validation errors", async () => {
  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "巴西销量和单车边际怎么样？",
      schema: makeSchema(),
    }));
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.modules[0].dimension, "国家");
    assert.equal(payload.modules[0].period, "2026-03");
  }, JSON.stringify({
    modules: [{ type: "bar_rank", metric: "边际", limit: 10 }],
  }));
});

test("finance AI assistant plan mode aligns explicit rank directions before returning modules", async () => {
  const schema = {
    headers: ["Month", "Country", "Sales Volume", "Total Margin"],
    monthColumn: "Month",
    salesColumn: "Sales Volume",
    dimensionColumns: ["Country"],
    totalMetrics: [
      { kind: "total", name: "Sales Volume", column: "Sales Volume" },
      { kind: "total", name: "Total Margin", column: "Total Margin" },
    ],
    unitMetrics: [{ kind: "unit", name: "单车边际", numeratorColumn: "Total Margin", denominatorColumn: "Sales Volume" }],
    excludedMetricColumns: [],
    requiredIssues: [],
    profile: {
      rowCount: 20,
      periods: [
        { key: "M03", label: "3月", sort: 3 },
        { key: "M04", label: "4月", sort: 4 },
      ],
      dimensionValueCounts: { Country: 12 },
    },
  };

  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "4月，列出Top 5的这个国家销量来，然后还有单车边际最低的5个国家也给我。",
      schema,
    }));
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.modules[0].sort, "value_desc");
    assert.equal(payload.modules[1].sort, "value_asc");
  }, JSON.stringify({
    modules: [
      {
        type: "bar_rank",
        metric: "Sales Volume",
        dimension: "Country",
        period: "M04",
        sort: "value_asc",
        limit: 5,
      },
      {
        type: "bar_rank",
        metric: "单车边际",
        dimension: "Country",
        period: "M04",
        sort: "value_desc",
        limit: 5,
      },
    ],
  }));
});

test("finance AI assistant plan mode converts budget target stacks into grouped comparison bars", async () => {
  const schema = {
    headers: ["Month", "Country", "数据口径", "Sales Volume"],
    monthColumn: "Month",
    salesColumn: "Sales Volume",
    dimensionColumns: ["Country", "数据口径"],
    totalMetrics: [
      { kind: "total", name: "Sales Volume", column: "Sales Volume" },
    ],
    unitMetrics: [],
    excludedMetricColumns: [],
    requiredIssues: [],
    profile: {
      rowCount: 40,
      periods: [
        { key: "M05", label: "5月", sort: 5 },
      ],
      dimensionValueCounts: { Country: 8, "数据口径": 2 },
    },
  };

  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "这个和预算目标比一下销量，分国家的。",
      schema,
    }));
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.modules[0].type, "grouped_bar");
    assert.equal(payload.modules[0].metric, "Sales Volume");
    assert.equal(payload.modules[0].dimension, "Country");
    assert.equal(payload.modules[0].seriesDimension, "数据口径");
    assert.equal(payload.modules[0].period, "M05");
    assert.equal(payload.modules[0].comparison, undefined);
  }, JSON.stringify({
    modules: [
      {
        type: "stacked_bar",
        metric: "Sales Volume",
        dimension: "Country",
        seriesDimension: "数据口径",
        period: "M05",
        limit: 8,
      },
    ],
  }));
});

test("finance AI assistant plan mode converts budget actual attribution into scenario waterfall bridges", async () => {
  const schema = {
    headers: ["Month", "Country", "数据口径", "Sales Volume", "Net Revenue"],
    monthColumn: "Month",
    salesColumn: "Sales Volume",
    dimensionColumns: ["Country", "数据口径"],
    totalMetrics: [
      { kind: "total", name: "Sales Volume", column: "Sales Volume" },
      { kind: "total", name: "Net Revenue", column: "Net Revenue" },
    ],
    unitMetrics: [],
    excludedMetricColumns: [],
    requiredIssues: [],
    profile: {
      rowCount: 40,
      periods: [
        { key: "M05", label: "5月", sort: 5 },
      ],
      dimensionValueCounts: { Country: 8, "数据口径": 2 },
    },
  };

  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "5月实际和预算比，销量差异来源是什么？按国家做瀑布桥。",
      schema,
    }));
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.modules[0].type, "waterfall_bridge");
    assert.equal(payload.modules[0].metric, "Sales Volume");
    assert.equal(payload.modules[0].dimension, "Country");
    assert.equal(payload.modules[0].period, "M05");
    assert.equal(payload.modules[0].comparison, "scenario");
    assert.equal(payload.modules[0].fromScenario, "预算");
    assert.equal(payload.modules[0].toScenario, "实际");
    assert.equal("fromPeriod" in payload.modules[0], false);
    assert.equal("toPeriod" in payload.modules[0], false);
  }, JSON.stringify({
    modules: [
      {
        type: "waterfall_bridge",
        metric: "Sales Volume",
        dimension: "Country",
        period: "M05",
        limit: 8,
      },
    ],
  }));
});

test("finance AI assistant plan mode falls back to deterministic target completion charts when provider returns prose", async () => {
  const schema = {
    headers: ["Month", "Country", "数据口径", "Sales Volume"],
    monthColumn: "Month",
    salesColumn: "Sales Volume",
    dimensionColumns: ["Country", "数据口径"],
    totalMetrics: [
      { kind: "total", name: "Sales Volume", column: "Sales Volume" },
    ],
    unitMetrics: [],
    excludedMetricColumns: [],
    requiredIssues: [],
    profile: {
      rowCount: 80,
      periods: [
        { key: "M04", label: "4月", sort: 4 },
        { key: "M05", label: "5月", sort: 5 },
      ],
      dimensionValueCounts: { Country: 20, "数据口径": 2 },
    },
  };

  await withMockedProvider(async (calls) => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "好的，目标完成情况呢",
      schema,
      state: {
        analysisContext: [{
          type: "detail_table",
          title: "5月 国家明细表",
          metric: "Sales Volume",
          dimension: "Country",
          period: "M05",
          filters: { "数据口径": ["实际"] },
        }],
      },
    }));
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(payload.modules[0].type, "grouped_bar");
    assert.equal(payload.modules[0].metric, "Sales Volume");
    assert.equal(payload.modules[0].dimension, "Country");
    assert.equal(payload.modules[0].seriesDimension, "数据口径");
    assert.equal(payload.modules[0].period, "M05");
    assert.equal(payload.modules[0].comparison, undefined);
  }, "我来帮你分析目标完成情况。");
});

test("finance AI assistant plan mode falls back to scenario waterfalls for target drag questions", async () => {
  const schema = {
    headers: ["Month", "Country", "数据口径", "Sales Volume"],
    monthColumn: "Month",
    salesColumn: "Sales Volume",
    dimensionColumns: ["Country", "数据口径"],
    totalMetrics: [
      { kind: "total", name: "Sales Volume", column: "Sales Volume" },
    ],
    unitMetrics: [],
    excludedMetricColumns: [],
    requiredIssues: [],
    profile: {
      rowCount: 80,
      periods: [
        { key: "M05", label: "5月", sort: 5 },
      ],
      dimensionValueCounts: { Country: 20, "数据口径": 2 },
    },
  };

  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "销量未完成目标，用瀑布图告诉我是谁贡献和拖累的",
      schema,
      state: {
        currentMetric: "Sales Volume",
        analysisContext: [{
          type: "grouped_bar",
          title: "5月 国家数据口径销量对比",
          metric: "Sales Volume",
          dimension: "Country",
          period: "M05",
          comparison: "scenario",
          fromScenario: "预算",
          toScenario: "实际",
        }],
      },
    }));
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.modules[0].type, "waterfall_bridge");
    assert.equal(payload.modules[0].metric, "Sales Volume");
    assert.equal(payload.modules[0].dimension, "Country");
    assert.equal(payload.modules[0].period, "M05");
    assert.equal(payload.modules[0].comparison, "scenario");
    assert.equal(payload.modules[0].fromScenario, "预算");
    assert.equal(payload.modules[0].toScenario, "实际");
    assert.equal("fromPeriod" in payload.modules[0], false);
    assert.equal("toPeriod" in payload.modules[0], false);
  }, "上游模型没有返回 JSON。");
});

test("finance AI assistant plan mode accepts unit-metric waterfall plans", async () => {
  const schema = {
    headers: ["Month", "Country", "Model", "Sales Volume", "Total Margin"],
    monthColumn: "Month",
    salesColumn: "Sales Volume",
    dimensionColumns: ["Country", "Model"],
    totalMetrics: [
      { kind: "total", name: "Sales Volume", column: "Sales Volume" },
      { kind: "total", name: "Total Margin", column: "Total Margin" },
    ],
    unitMetrics: [{ kind: "unit", name: "单车边际", numeratorColumn: "Total Margin", denominatorColumn: "Sales Volume" }],
    excludedMetricColumns: [],
    requiredIssues: [],
    profile: {
      rowCount: 5341,
      periods: [
        { key: "M03", label: "3月", sort: 3 },
        { key: "M04", label: "4月", sort: 4 },
      ],
      dimensionValueCounts: { Country: 20, Model: 12 },
    },
  };

  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "泰国单车边际多少呀？然后它环比的一个成绩如何？主要是哪些车型影响的?",
      schema,
    }));
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.modules[0].type, "waterfall_bridge");
    assert.equal(payload.modules[0].metric, "单车边际");
    assert.equal(payload.modules[0].dimension, "Model");
    assert.equal(payload.modules[0].fromPeriod, "M03");
    assert.equal(payload.modules[0].toPeriod, "M04");
  }, JSON.stringify({
    modules: [
      {
        type: "waterfall_bridge",
        metric: "单车边际",
        dimension: "Model",
        fromPeriod: "M03",
        toPeriod: "M04",
        filters: { Country: ["泰国"] },
        limit: 5,
      },
    ],
  }));
});

test("finance AI assistant plan mode keeps supporting volume and revenue charts for unit composition analysis", async () => {
  const schema = {
    headers: ["Month", "Country", "Model", "Sales Volume", "Net Revenue", "Total Margin"],
    monthColumn: "Month",
    salesColumn: "Sales Volume",
    dimensionColumns: ["Country", "Model"],
    totalMetrics: [
      { kind: "total", name: "Sales Volume", column: "Sales Volume" },
      { kind: "total", name: "Net Revenue", column: "Net Revenue" },
      { kind: "total", name: "Total Margin", column: "Total Margin" },
    ],
    unitMetrics: [{ kind: "unit", name: "单车边际", numeratorColumn: "Total Margin", denominatorColumn: "Sales Volume" }],
    excludedMetricColumns: [],
    requiredIssues: [],
    profile: {
      rowCount: 5341,
      periods: [
        { key: "M04", label: "4月", sort: 4 },
        { key: "M05", label: "5月", sort: 5 },
      ],
      dimensionValueCounts: { Country: 20, Model: 12 },
    },
  };

  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "巴西单车边际构成分析，除了瀑布图，也看一下量比较和收入比较。",
      schema,
    }));
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(payload.modules.map((module) => module.type), ["waterfall_bridge", "grouped_bar", "grouped_bar"]);
    assert.equal(payload.modules[0].metric, "单车边际");
    assert.equal(payload.modules[0].dimension, "Model");
    assert.equal(payload.modules[1].metric, "Sales Volume");
    assert.equal(payload.modules[1].comparison, "mom");
    assert.equal(payload.modules[2].metric, "Net Revenue");
    assert.equal(payload.modules[2].comparison, "mom");
  }, JSON.stringify({
    modules: [
      {
        type: "waterfall_bridge",
        metric: "单车边际",
        dimension: "Model",
        fromPeriod: "M04",
        toPeriod: "M05",
        filters: { Country: ["巴西"] },
        limit: 8,
      },
      {
        type: "grouped_bar",
        metric: "Sales Volume",
        dimension: "Model",
        period: "M05",
        comparison: "mom",
        filters: { Country: ["巴西"] },
        limit: 8,
      },
      {
        type: "grouped_bar",
        metric: "Net Revenue",
        dimension: "Model",
        period: "M05",
        comparison: "mom",
        filters: { Country: ["巴西"] },
        limit: 8,
      },
    ],
  }));
});

test("finance AI assistant rejects direct workbook modes before provider calls", async () => {
  await withMockedProvider(async (calls) => {
    const workbook = {
      fileName: "source.xlsx",
      totalRowCount: 2,
      sheets: [
        {
          name: "明细",
          headers: ["月份", "国家", "销量"],
          rowCount: 2,
          rows: [
            { "月份": "2026-03", "国家": "巴西", "销量": 100 },
            { "月份": "2026-04", "国家": "巴西", "销量": 120 },
          ],
        },
      ],
    };
    const selection = {
      request: { columns: ["月份", "国家", "销量"], rowLimit: 10 },
      sheetName: "明细",
      headers: ["月份", "国家", "销量"],
      rowCount: 1,
      totalMatchedRowCount: 1,
      omittedRowCount: 0,
      rows: [{ "月份": "2026-04", "国家": "巴西", "销量": 120 }],
    };

    const directRequests = [
      { mode: "analyze", question: "销量环比如何？", workbook },
      { mode: "data_request", question: "销量环比如何？", workbook },
      { mode: "analyze_selection", question: "销量环比如何？", workbook, selection },
    ];

    for (const body of directRequests) {
      const response = await POST(makeRequest(body));
      const payload = await response.json();

      assert.equal(response.status, 400);
      assert.equal(payload.errorCode, "unsupported_mode");
      assert.equal(payload.message, "当前仅支持分析计划和结果解读模式。");
      assert.equal("error" in payload, false);
    }

    assert.equal(calls.length, 0);
  }, JSON.stringify({ answer: "不应调用上游。", charts: [] }));
});

test("finance AI assistant reports empty provider content as a distinct diagnosis", async () => {
  await withMockedProvider(async () => {
    const response = await POST(makeRequest({
      mode: "plan",
      question: "销量环比如何？",
      schema: makeSchema(),
    }));
    const payload = await response.json();

    assert.equal(response.status, 502);
    assert.equal(payload.errorCode, "provider_empty_response");
    assert.equal(payload.message, "AI 服务暂时不可用，请稍后重试。");
    assert.equal(typeof payload.requestId, "string");
    assert.equal("attempts" in payload, false);
  }, "");
});

test("finance AI assistant stays public while the private tool access endpoint remains for gated tools", async () => {
  const publicResponse = await POST(makeRequest({
    mode: "plan",
    question: "巴西 3 月边际怎么看？",
    schema: {},
  }));
  const publicPayload = await publicResponse.json();

  assert.equal(publicResponse.status, 400);
  assert.equal(publicPayload.errorCode, "invalid_schema");

  const accessResponse = await POSTAccess(makeRequest({
    key: "test-private-tool-access-key",
  }));
  const accessPayload = await accessResponse.json();

  assert.equal(accessResponse.status, 200);
  assert.equal(typeof accessPayload.token, "string");
  assert.equal(accessPayload.token.length > 20, true);
  assert.equal(typeof accessPayload.expiresAt, "string");
  const accessExpiresAt = Date.parse(accessPayload.expiresAt);
  assert.equal(Number.isFinite(accessExpiresAt), true);
  assert.ok(accessExpiresAt > Date.now());
  assert.ok(accessExpiresAt - Date.now() <= 2 * 60 * 60 * 1000 + 5_000);

  const rejectedResponse = await POSTAccess(makeRequest({
    key: "wrong-key",
  }));
  const rejectedPayload = await rejectedResponse.json();

  assert.equal(rejectedResponse.status, 401);
  assert.equal(rejectedPayload.errorCode, "access_denied");
});

test("finance AI assistant API strips raw-row-like summaries before explain provider calls", async () => {
  await withMockedProvider(async (calls) => {
    const response = await POST(makeRequest({
      mode: "explain",
      question: "今年 3 月巴西单车边际是多少？",
      computedSummary: {
        modules: [{ metric: "单车边际", value: 35 }],
        rawRows: Array.from({ length: 80 }, (_, index) => ({ country: `raw-secret-${index}`, amount: index })),
      },
    }));
    const payload = await response.json();
    const providerBody = JSON.stringify(calls[0]);

    assert.equal(response.status, 200);
    assert.equal(payload.message, "解释完成");
    assert.match(providerBody, /聚合结果足够回答/);
    assert.match(providerBody, /排名、占比、变化贡献/);
    assert.match(providerBody, /不要说看不到明细/);
    assert.doesNotMatch(providerBody, /已省略完整明细数组/);
    assert.doesNotMatch(providerBody, /未展开/);
    assert.doesNotMatch(providerBody, /截断/);
    assert.doesNotMatch(providerBody, /raw-secret-79/);
    assert.doesNotMatch(providerBody, /raw-secret-0/);
  }, "解释完成");
});

test("finance AI assistant uses lighter provider settings for explanation calls", async () => {
  const route = await readProjectFile("src/app/api/tools/finance-ai-assistant/route.ts");
  const providerHelper = await readProjectFile("src/lib/ai/callProvider.ts");

  assert.match(route, /const FINANCE_AI_PLAN_TIMEOUT_MS = 60000/);
  assert.match(route, /const FINANCE_AI_EXPLAIN_TIMEOUT_MS = 25000/);
  assert.match(providerHelper, /maxTokens\?: number/);
  assert.match(route, /const timeoutMs = options\.timeoutMs \?\? FINANCE_AI_PLAN_TIMEOUT_MS/);
  assert.match(providerHelper, /max_tokens: options\.maxTokens \?\? \(options\.jsonMode \? 1800 : 1200\)/);
  assert.match(route, /jsonMode: false, timeoutMs: FINANCE_AI_EXPLAIN_TIMEOUT_MS, maxTokens: 700, signal: req\.signal/);
});

test("finance AI assistant API rejects the removed public provider diagnostic", async () => {
  await withMockedProvider(async (calls) => {
    const response = await POST(makeRequest({
      mode: "diagnose",
    }));
    const payload = await response.json();
    assert.equal(response.status, 400);
    assert.equal(payload.errorCode, "unsupported_mode");
    assert.equal(payload.message, "当前仅支持分析计划和结果解读模式。");
    assert.equal(calls.length, 0);
  }, "OK");
});

test("finance AI assistant API rejects malformed schemas before planning context build", async () => {
  const response = await POST(makeRequest({
    mode: "plan",
    question: "巴西 3 月边际怎么看？",
    schema: {},
  }));
  const payload = await response.json();

  assert.equal(response.status, 400);
  assert.equal(payload.errorCode, "invalid_schema");
});

test("finance AI assistant API rejects malformed nested schema and state without crashing", async () => {
  const malformedSchema = {
    ...makeSchema(),
    totalMetrics: [null],
    profile: {
      ...makeSchema().profile,
      periods: [null],
    },
  };
  const response = await POST(makeRequest({
    mode: "plan",
    question: "巴西 3 月边际怎么看？",
    schema: malformedSchema,
    state: {
      recentQuestions: [1],
      chartHistory: [null],
    },
  }));
  const payload = await response.json();

  assert.equal(response.status, 400);
  assert.equal(payload.errorCode, "invalid_schema");
});

test("finance AI assistant page is an independent chat workbench", async () => {
  const page = await readProjectFile("src/app/finance/finance-ai-assistant/page.tsx");
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");

  assert.match(page, /财务分析 AI 助手/);
  assert.match(page, /FinanceAIAssistantTool/);
  assert.match(page, /min-h-screen/);
  assert.doesNotMatch(page, /fixed inset-0 overflow-hidden/);
  assert.match(client, /\/api\/tools\/finance-ai-assistant/);
  assert.doesNotMatch(client, /\/api\/tools\/finance-ai-assistant\/access/);
  assert.doesNotMatch(client, /FINANCE_AI_ACCESS_HEADER/);
  assert.doesNotMatch(client, /\[FINANCE_AI_ACCESS_HEADER\]: accessToken/);
  assert.doesNotMatch(client, /if \(!accessToken\) \{/);
  assert.match(client, /type ChatMessage/);
  assert.match(client, /chartCards/);
  assert.match(client, /PlotlyChart/);
  assert.match(client, /FinanceAIMessageContent/);
  assert.match(client, /ReactMarkdown/);
  assert.match(client, /remarkMath/);
  assert.match(client, /rehypeKatex/);
  assert.match(client, /normalizeChatMathMarkdown/);
  assert.match(client, /normalizeMarkdownStrongEmphasis/);
  assert.match(client, /发送问题时，模型服务会收到问题、相关对话、字段和期间/);
  assert.match(client, /上传一张经营明细后，可以直接问单车边际/);
  assert.match(client, /inferFinanceSchema/);
  assert.match(client, /FinanceRawWorkbook/);
  assert.match(client, /buildChartSpec/);
  assert.match(client, /buildMetricSnapshot/);
  assert.match(client, /buildTrendSeries/);
  assert.match(client, /buildBarRank/);
  assert.match(client, /buildWaterfallBridge/);
  assert.match(client, /callAI\("plan"/);
  assert.match(client, /callAI\("explain"/);
  assert.match(client, /workbook/);
  assert.match(client, /getRequestedRankLimit/);
  assert.match(client, /recentAssistantMessages/);
  assert.match(client, /analysisContext/);
  assert.match(client, /buildAnalysisContext/);
  assert.match(client, /answerItems/);
  assert.match(client, /hasCompleteDetailTable/);
  assert.match(client, /provider_timeout/);
  assert.match(client, /AI 服务分析超时/);
  assert.match(client, /const provisionalAssistantId = `assistant-\$\{Date\.now\(\)\}`/);
  assert.match(client, /正在补充解读/);
  assert.match(client, /setMessages\(\(current\) => \[\s*\.\.\.current,\s*\{\s*id: provisionalAssistantId/s);
  assert.match(client, /setMessages\(\(current\) => current\.map\(\(message\) =>/);
  assert.doesNotMatch(client, /buildLocalFinanceAnalysis/);
  assert.doesNotMatch(client, /applyFinanceAIDataRequest/);
  assert.doesNotMatch(client, /callAI\("data_request"/);
  assert.doesNotMatch(client, /callAI\("analyze_selection"/);
  assert.match(client, /useEffect/);
  assert.doesNotMatch(client, /newDatasetMessages/);
  assert.doesNotMatch(client, /assistant-upload/);
  assert.match(client, /finance-ai-assistant-panel \$\{workbook \? "is-ready" : ""\}/);
  assert.match(client, /\{workbook \? \(\s*<div className="finance-ai-header-actions">/);
  assert.match(client, /!\s*workbook\s*\?/);
  assert.doesNotMatch(client, /finance-ai-empty-state \$\{workbook \? "is-loaded" : ""\}/);
  assert.doesNotMatch(client, /localStorage/);
  assert.doesNotMatch(client, /sessionStorage/);
  assert.doesNotMatch(client, /IndexedDB/);
});

test("finance AI assistant bounds browser workbook uploads before local parsing", async () => {
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");
  const parseStart = client.indexOf("async function parseFile(file: File)");
  const fileTextRead = client.indexOf("file.text()", parseStart);
  const fileBufferRead = client.indexOf("file.arrayBuffer()", parseStart);
  const firstFileRead = Math.min(fileTextRead, fileBufferRead);
  const sizeCheck = client.indexOf("file.size > FINANCE_AI_UPLOAD_MAX_BYTES", parseStart);
  const rowCountBuild = client.indexOf("totalRowCount: sheets.reduce", parseStart);
  const rowCountCheck = client.indexOf("workbook.totalRowCount > FINANCE_AI_UPLOAD_MAX_ROWS", parseStart);
  const previewBuild = client.indexOf("buildFinanceAnalysisRowsFromWorkbook(workbook)", parseStart);

  assert.match(client, /const FINANCE_AI_UPLOAD_MAX_BYTES = 10 \* 1024 \* 1024;/);
  assert.match(client, /const FINANCE_AI_UPLOAD_MAX_ROWS = 20_000;/);
  assert.ok(sizeCheck > parseStart && sizeCheck < firstFileRead, "file size must be checked before reading file content");
  assert.match(client.slice(sizeCheck, firstFileRead), /文件过大/);
  assert.ok(rowCountCheck > rowCountBuild && rowCountCheck < previewBuild, "row count must be checked before preview row generation");
  assert.match(client.slice(rowCountCheck, previewBuild), /行数过多/);
});

test("finance AI assistant collapses non-chat chrome after data is loaded", async () => {
  const styles = await readRouteStylesheets("financeAi");

  assert.match(styles, /--finance-ai-ready-header-action-clearance:\s*156px/);
  assert.match(styles, /\.finance-ai-assistant-panel\.is-ready\s+\.finance-ai-chat-header\s*\{[\s\S]*padding:\s*6px\s+var\(--finance-ai-ready-header-action-clearance\)\s+4px\s+0/s);
  assert.match(styles, /\.finance-ai-assistant-panel\.is-ready\s+\.finance-ai-chat-header\s+\.finance-ai-avatar/s);
  assert.doesNotMatch(styles, /\.finance-ai-empty-state\.is-loaded/);
  assert.match(styles, /\.finance-ai-assistant-panel\.is-ready\s+\.finance-ai-chat\s*\{[\s\S]*padding-top:\s*10px/s);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*--finance-ai-ready-header-action-clearance:\s*116px/s);
});

test("finance AI assistant chat styles size embedded chart cards", async () => {
  const styles = await readRouteStylesheets("financeAi");
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");

  assert.match(styles, /\.finance-ai-page/);
  assert.match(styles, /\.finance-ai-chat/);
  assert.match(styles, /\.finance-ai-message\.is-assistant/);
  assert.match(styles, /\.finance-ai-chart-grid/);
  assert.match(styles, /\.finance-ai-chart-grid\s*\{[\s\S]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(styles, /\.finance-ai-chart-card/);
  assert.match(styles, /\.finance-ai-message\.is-assistant\s+\.finance-ai-message-bubble\s*\{[\s\S]*width:\s*100%/s);
  assert.match(styles, /\.finance-ai-chart-grid\s+\.finance-ai-chart-card:only-child:not\(\.is-large\)\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/s);
  assert.match(styles, /\.finance-ai-chart-card\.is-large\s*\{[\s\S]*grid-column:\s*1\s*\/\s*-1/s);
  assert.doesNotMatch(styles, /\.finance-ai-chart-card\.is-small/);
  assert.match(styles, /\.finance-ai-chart-host\s*\{[\s\S]*min-height:\s*210px/s);
  assert.doesNotMatch(styles, /\.finance-ai-chart-zoom/);
  assert.doesNotMatch(styles, /\.finance-ai-chart-modal/);
  assert.doesNotMatch(client, /Maximize2/);
  assert.doesNotMatch(client, /expandedChart/);
  assert.doesNotMatch(client, /<p>\{card\.note\}<\/p>/);
  assert.match(styles, /\.finance-ai-markdown/);
  assert.match(styles, /\.finance-ai-markdown\s+\.katex-display/);
});

test("finance AI assistant chart surfaces blend with the warm page background", async () => {
  const styles = await readRouteStylesheets("financeAi");

  assert.match(styles, /--finance-ai-page-surface:\s*color-mix\(in srgb,\s*var\(--background\)\s*86%,\s*var\(--border\)\)/);
  assert.match(styles, /--finance-ai-chart-surface:\s*color-mix\(in srgb,\s*var\(--finance-ai-page-surface\)\s*88%,\s*var\(--card\)\)/);
  assert.match(styles, /--finance-ai-chart-border:\s*color-mix\(in srgb,\s*var\(--border\)\s*86%,\s*var\(--accent\)\)/);
  assert.match(styles, /--finance-ai-chart-shadow:\s*0 12px 28px color-mix\(in srgb,\s*var\(--foreground\)\s*5%,\s*transparent\)/);
  assert.match(styles, /\.finance-ai-page\s*\{[\s\S]*background:\s*var\(--finance-ai-page-surface\)/s);
  assert.match(styles, /\.finance-ai-chart-card\s*\{[\s\S]*background:\s*var\(--finance-ai-chart-surface\)/s);
  assert.match(styles, /\.finance-ai-demo-card\s*\{[\s\S]*background:\s*var\(--finance-ai-chart-surface\)/s);
  assert.match(styles, /\.finance-ai-chart-host\s*\{[\s\S]*background:\s*transparent/s);
  assert.doesNotMatch(styles, /#f7f5ef/);
  assert.doesNotMatch(styles, /#d7cdbc/);
  assert.doesNotMatch(styles, /rgba\(64,\s*52,\s*36,\s*0\.045\)/);
  assert.doesNotMatch(styles, /\.finance-ai-chart-card\s*\{[^}]*background:\s*rgba\(255,\s*255,\s*255/s);
  assert.doesNotMatch(styles, /\.finance-ai-demo-card\s*\{[^}]*background:\s*rgba\(255,\s*255,\s*255/s);
});

test("finance AI assistant does not interleave pure metric cards into narrative text", async () => {
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");

  assert.match(client, /buildAssistantMessageSections/);
  assert.doesNotMatch(client, /splitAssistantTextForMetricCards/);
  assert.doesNotMatch(client, /metricCards/);
  assert.doesNotMatch(client, /finance-ai-inline-chart-grid/);
  assert.match(client, /messageSections\.map/);
});

test("finance AI assistant rank detail tables keep numeric cells for shared unit scaling", async () => {
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");

  assert.doesNotMatch(client, /formatTableNumber\(item\.value/);
  assert.doesNotMatch(client, /formatTableNumber\(item\.changeValue/);
  assert.match(client, /item\.value,/);
  assert.match(client, /item\.changeValue,/);
});

test("finance AI assistant detail tables use Excel-style header filter menus", async () => {
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");
  const chartDemo = await readProjectFile("src/app/finance/finance-ai-assistant/chart-demo/FinanceAIChartDemo.tsx");
  const detailTable = await readProjectFile("src/components/finance/FinanceAIDetailTable.tsx");
  const styles = await readRouteStylesheets("financeAi");

  assert.match(client, /FinanceAIDetailTable/);
  assert.match(chartDemo, /FinanceAIDetailTable/);
  assert.match(detailTable, /function FinanceAIDetailTable/);
  assert.match(detailTable, /appliedFilters/);
  assert.match(detailTable, /appliedNumericFilters/);
  assert.match(detailTable, /openFilterMenu/);
  assert.match(detailTable, /createPortal/);
  assert.match(detailTable, /filteredRows/);
  assert.match(detailTable, /parseTableNumber/);
  assert.match(detailTable, /numericFilterMatches/);
  assert.match(detailTable, /NumericFilterOperator/);
  assert.match(detailTable, /finance-ai-detail-filter-trigger/);
  assert.match(detailTable, /finance-ai-detail-filter-menu/);
  assert.match(detailTable, /finance-ai-detail-number-filter/);
  assert.match(detailTable, /大于/);
  assert.match(detailTable, /小于/);
  assert.match(detailTable, /介于/);
  assert.match(detailTable, /全选/);
  assert.match(detailTable, /清空/);
  assert.match(detailTable, /应用/);
  assert.match(client, /spec\.kind === "detail_table"/);
  assert.match(detailTable, /finance-ai-detail-table-count/);
  assert.match(styles, /\.finance-ai-detail-table-wrap/);
  assert.match(styles, /\.finance-ai-detail-filter-trigger/);
  assert.match(styles, /\.finance-ai-detail-filter-menu/);
  assert.match(styles, /\.finance-ai-detail-number-filter/);
  assert.match(styles, /\.finance-ai-detail-number-inputs/);
  assert.match(styles, /\.finance-ai-detail-table th/);
  assert.doesNotMatch(detailTable, /className="finance-ai-detail-table-filter"/);
  assert.doesNotMatch(detailTable, /finance-ai-detail-table-filters/);
});

test("finance AI detail table search matches formatted numeric values without separators", () => {
  assert.equal(filterTableValueBySearchText("123,456", "45"), true);
  assert.equal(filterTableValueBySearchText("123,456", "3456"), true);
  assert.equal(filterTableValueBySearchText("123,456", "123456"), true);
  assert.equal(filterTableValueBySearchText("12,345.67万", "2345.67"), true);
  assert.equal(filterTableValueBySearchText("106.2%", "6.2"), true);
  assert.equal(filterTableValueBySearchText("巴西", "西"), true);
  assert.equal(filterTableValueBySearchText("123,456", "789"), false);
});

test("finance AI detail tables carry business table variants and metadata", async () => {
  const types = await readProjectFile("src/lib/finance/charts/types.ts");
  const detailTable = await readProjectFile("src/components/finance/FinanceAIDetailTable.tsx");
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");
  const spec = buildDirectChartSpec({
    type: "detail_table",
    title: "国家销量与单车边际环比对比表",
    variant: "comparison",
    meta: {
      primaryDimension: "国家",
      metrics: ["销量", "单车边际"],
      period: "2026-03",
      periods: ["2026-02", "2026-03"],
      comparison: "mom",
      filters: { "数据口径": ["实际"] },
      focusValues: [{ dimension: "国家", value: "巴西" }],
    },
    columns: ["国家", "销量上期", "销量本期", "销量环比变化", "单车边际上期", "单车边际本期", "单车边际环比变化"],
    rows: [["巴西", 80, 100, 20, 25, 35, 10]],
  });

  assert.match(types, /FinanceTableVariant/);
  assert.match(types, /tableVariant\?/);
  assert.match(types, /tableMeta\?/);
  assert.equal(spec.tableVariant, "comparison");
  assert.deepEqual(spec.tableMeta.metrics, ["销量", "单车边际"]);
  assert.deepEqual(spec.tableMeta.periods, ["2026-02", "2026-03"]);
  assert.equal(spec.tableMeta.comparison, "mom");
  assert.match(detailTable, /getTableVariantLabel/);
  assert.match(detailTable, /finance-ai-detail-table-kind/);
  assert.match(detailTable, /spec\.tableVariant/);
  assert.match(client, /tableVariant/);
  assert.match(client, /tableMeta/);
});

test("finance AI follow-up planning context preserves table metrics, periods, comparison and focus values", () => {
  const prompt = buildFinanceAIPlanningContext(makeSchema(), {
    recentQuestions: ["哪些国家销量和单车边际都增长？", "为什么巴西下降这么多？"],
    chartHistory: [{ type: "detail_table", title: "国家销量与单车边际环比对比表" }],
    analysisContext: [{
      type: "detail_table",
      chartKind: "detail_table",
      title: "国家销量与单车边际环比对比表",
      tableVariant: "comparison",
      metrics: ["销量", "单车边际"],
      dimension: "国家",
      period: "2026-03",
      periods: ["2026-02", "2026-03"],
      comparison: "mom",
      filters: { "数据口径": ["实际"] },
      focusValues: [
        { dimension: "国家", value: "巴西" },
        { dimension: "国家", value: "西班牙" },
      ],
    }],
  });

  assert.match(prompt, /tableVariant/);
  assert.match(prompt, /comparison/);
  assert.match(prompt, /metrics/);
  assert.match(prompt, /periods/);
  assert.match(prompt, /focusValues/);
  assert.match(prompt, /巴西/);
  assert.match(prompt, /西班牙/);
  assert.match(prompt, /这张表|这个表|上张表/);
  assert.match(prompt, /刚才.*指标|metrics/);
  assert.match(prompt, /仍然.*当前上传底稿重新规划/);
  assert.match(prompt, /不要只围绕上一轮可见表格/);
});

test("finance AI prompts ask detail tables to include useful comparison columns", () => {
  const context = buildFinanceAIPlanningContext(makeSchema(), {
    recentQuestions: ["把国家销量和单车边际都增长的列出来"],
    chartHistory: [],
  });

  assert.match(context, /detail_table.*上期.*本期.*变化.*变化率|上期.*本期.*变化.*变化率.*detail_table/);
  assert.match(context, /表格.*至少.*4.*列|至少.*4.*列.*表格/);
});

test("finance AI assistant pivots multi-metric mom detail tables into compact project rows", async () => {
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");
  const detailTable = await readProjectFile("src/lib/finance-ai/detail-table.ts");

  assert.match(client, /buildMomComparisonDetailRows/);
  assert.match(client, /module\.comparison === "mom"/);
  assert.match(client, /module\.metrics\.length > 1/);
  assert.match(detailTable, /项目/);
  assert.match(detailTable, /上期/);
  assert.match(detailTable, /本期/);
  assert.match(detailTable, /变化率/);
});

test("finance AI assistant supports conjunctive multi-metric growth questions", async () => {
  const schema = makeSchema({
    totalMetrics: [
      { kind: "total", name: "销量", column: "销量" },
      { kind: "total", name: "边际", column: "边际" },
    ],
    unitMetrics: [{ kind: "unit", name: "单车边际", numeratorColumn: "边际", denominatorColumn: "销量" }],
  });
  const context = buildFinanceAIPlanningContext(schema, {
    recentQuestions: ["哪些国家销量和单车边际都增长的？"],
    chartHistory: [],
  });
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");

  assert.match(context, /多个指标.*都增长|都增长.*多个指标/);
  assert.match(context, /detail_table/);
  assert.match(context, /comparison:"mom"/);
  assert.match(client, /buildMomComparisonDetailRows/);
  assert.match(client, /\`\$\{metric\}环比变化\`/);
  assert.doesNotMatch(client, /columns\.push\(\`\$\{primaryMetric\}环比变化\`\)/);
});

test("finance AI chart demo page renders all demo chart styles", async () => {
  const page = await readProjectFile("src/app/finance/finance-ai-assistant/chart-demo/page.tsx");
  const client = await readProjectFile("src/app/finance/finance-ai-assistant/chart-demo/FinanceAIChartDemo.tsx");
  const demoSpecs = await readProjectFile("src/lib/finance-ai/chart-demo.ts");
  const styles = await readRouteStylesheets("financeAi");

  assert.match(page, /FinanceAIChartDemo/);
  assert.match(client, /buildFinanceAIChartDemoSpecs/);
  assert.match(client, /plotly\.js-dist-min/);
  assert.match(client, /FinanceAIDetailTable/);
  assert.match(client, /finance-ai-demo-grid/);
  assert.match(demoSpecs, /percent_stacked_bar/);
  assert.match(demoSpecs, /pareto_rank/);
  assert.match(demoSpecs, /small_multiples_trend/);
  assert.match(demoSpecs, /scatter_bubble/);
  assert.match(demoSpecs, /detail_table/);
  assert.match(demoSpecs, /13665/);
  assert.match(styles, /\.finance-ai-demo-page/);
  assert.match(styles, /\.finance-ai-demo-grid/);
});

test("finance AI chart demos are generated by the central chart builder", async () => {
  const demoSpecs = await readProjectFile("src/lib/finance-ai/chart-demo.ts");

  assert.match(demoSpecs, /buildDirectChartSpec/);
  assert.match(demoSpecs, /FinanceAIDirectChart/);
  assert.match(demoSpecs, /\.map\(\(chart\) => buildDirectChartSpec\(chart\)\)/);
  assert.doesNotMatch(demoSpecs, /function spec\(/);
  assert.doesNotMatch(demoSpecs, /const COLORS/);
  assert.doesNotMatch(demoSpecs, /const baseLayout/);
  assert.doesNotMatch(demoSpecs, /const baseConfig/);
});

test("finance AI assistant public demo is a read-only simulated chat", async () => {
  const page = await readProjectFile("src/app/finance/finance-ai-assistant/demo/page.tsx");
  const client = await readProjectFile("src/app/finance/finance-ai-assistant/demo/FinanceAIConversationDemo.tsx");
  const story = await readProjectFile("src/lib/finance-ai/demo-story.js");
  const styles = await readRouteStylesheets("financeAi");

  assert.match(page, /FinanceAIConversationDemo/);
  assert.match(page, /只读示例/);
  assert.match(client, /"use client"/);
  assert.match(client, /SIMULATED_MESSAGES/);
  assert.match(client, /finance-ai-page/);
  assert.match(client, /finance-ai-message is-user/);
  assert.match(client, /finance-ai-message is-assistant/);
  assert.match(client, /FinanceAIMessageContent/);
  assert.match(client, /FinanceAIChartGrid/);
  assert.match(client, /FinanceAIDetailTable/);
  assert.match(client, /plotly\.js-dist-min/);
  assert.match(client, /buildDirectChartSpec/);
  assert.match(client, /buildFinanceAIDemoStory/);
  assert.match(client, /buildBusinessDemoCharts/);
  assert.match(client, /buildSimulatedMessages/);
  assert.match(client, /BUSINESS_DEMO_CHARTS/);
  assert.match(client, /整体 KPI 表现怎么样/);
  assert.match(client, /销量、净收入和边际都看一下/);
  assert.match(client, /story\.regionScenario/);
  assert.match(client, /story\.countryMetrics/);
  assert.match(client, /story\.countryUnitMarginBridge/);
  assert.match(client, /story\.regionMom/);
  assert.match(client, /story\.totalMarginBridge/);
  assert.match(story, /createOperatingDetailSampleRows/);
  assert.match(story, /createBudgetOperatingDetailRows/);
  assert.doesNotMatch(client, /30680|1025700000|S56 EV|Tiggo 8|Arrizo 5|T18 HEV/);
  assert.doesNotMatch(client, /右舵|独联体|马来西亚|西班牙/);
  assert.doesNotMatch(client, /销量、净收入、边际和利润/);
  assert.doesNotMatch(client, /这类问题/);
  assert.doesNotMatch(client, /这个问题用/);
  assert.doesNotMatch(client, /不能只列环比百分比/);
  assert.doesNotMatch(client, /最好用/);
  assert.doesNotMatch(client, /下一步应该/);
  assert.doesNotMatch(client, /应该先/);
  assert.doesNotMatch(client, /车型结构/);
  assert.doesNotMatch(client, /单车净收入走弱/);
  assert.doesNotMatch(client, /销量增长贡献/);
  assert.doesNotMatch(client, /结构及其他/);
  assert.doesNotMatch(client, /3月 vs 4月车型单车边际/);
  assert.doesNotMatch(client, /国家经营定位气泡图/);
  assert.match(client, /finance-ai-composer/);
  assert.match(client, /finance-ai-readonly-composer/);
  assert.match(client, /disabled/);
  assert.match(client, /只读示例，不能追问或编辑/);
  assert.match(client, /进入正式助手/);
  assert.doesNotMatch(client, /fetch\(/);
  assert.doesNotMatch(client, /\/api\/tools\/finance-ai-assistant/);
  assert.doesNotMatch(client, /type="file"/);
  assert.doesNotMatch(client, /onSubmit/);
  assert.doesNotMatch(client, /onChange/);
  assert.match(styles, /\.finance-ai-conversation-demo/);
  assert.match(styles, /\.finance-ai-readonly-pill/);
  assert.match(styles, /\.finance-ai-readonly-composer\s*\{[\s\S]*align-items:\s*center/s);
  assert.match(styles, /\.finance-ai-readonly-composer\s+input\s*\{[\s\S]*height:\s*40px/s);
});

test("finance AI assistant is styled and isolated from global assistant", async () => {
  const styles = await readRouteStylesheets("financeAi");
  const shell = await readProjectFile("src/components/ClientShell.tsx");
  const { default: sitemap } = await import("../src/app/sitemap.ts");
  const { getRouteChrome } = await import("../src/lib/site/route-chrome.ts");
  const { sitePageUrl } = await import("../src/lib/site/config.ts");
  const content = await readProjectFile("src/lib/data/thinkingLabContent.ts");

  assert.match(styles, /\.finance-ai-page/);
  assert.match(styles, /\.finance-ai-chat/);
  assert.match(styles, /\.finance-ai-message\.is-assistant/);
  assert.match(styles, /\.finance-ai-chart-card/);
  assert.match(styles, /\.finance-ai-chart-host/);
  assert.match(styles, /@media \(max-width: 760px\)/);
  assert.match(shell, /chrome\.assistant && <ChatWidget \/>/);
  for (const pathname of ["/finance/finance-ai-assistant/", "/finance/finance-ai-assistant/demo/", "/tools/finance-ai-assistant/"]) {
    assert.equal(getRouteChrome(pathname).assistant, false, `${pathname} should not stack the site assistant`);
  }
  const sitemapUrls = sitemap().map((entry) => entry.url);
  assert.ok(sitemapUrls.includes(sitePageUrl("/finance/finance-ai-assistant")));
  assert.ok(sitemapUrls.includes(sitePageUrl("/finance/finance-ai-assistant/demo")));
  assert.equal(sitemapUrls.includes(sitePageUrl("/tools/finance-ai-assistant")), false);
  assert.doesNotMatch(content, /finance-ai-assistant/);
});

test("finance AI assistant page follows the site chat assistant interaction style", async () => {
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");
  const styles = await readRouteStylesheets("financeAi");
  const financeAIPageBlock = styles.match(/(?:^|\n)\.finance-ai-page\s*\{(?<block>[^}]*)\}/)?.groups?.block ?? "";
  const financeAIChatBlock = styles.match(/(?:^|\n)\.finance-ai-chat\s*\{(?<block>[^}]*)\}/)?.groups?.block ?? "";
  const financeAIComposerDockBlock = styles.match(/(?:^|\n)\.finance-ai-composer-dock\s*\{(?<block>[^}]*)\}/)?.groups?.block ?? "";
  const financeAIMobileUploadPreviewBlock = styles.match(/@media \(max-width:\s*760px\)[\s\S]*?\.finance-ai-upload-preview-list\s*\{(?<block>[^}]*)\}/)?.groups?.block ?? "";

  assert.match(client, /finance-ai-avatar/);
  assert.doesNotMatch(client, /finance-ai-access-gate/);
  assert.doesNotMatch(client, /finance-ai-access-card/);
  assert.doesNotMatch(client, /finance-ai-access-form/);
  assert.match(client, /finance-ai-upload-chip/);
  assert.match(client, /finance-ai-upload-workbench/);
  assert.match(client, /finance-ai-upload-dropzone/);
  assert.match(client, /finance-ai-upload-preview-list/);
  assert.doesNotMatch(client, /finance-ai-upload-footnote/);
  assert.match(client, /EMPTY_STATE_PREVIEW_CHARTS/);
  assert.match(client, /makeEmptyStatePreviewSpec/);
  assert.match(client, /showticklabels:\s*false/);
  assert.match(client, /annotations:\s*\[\]/);
  assert.doesNotMatch(client, /上传经营明细后，直接对话生成趋势、排名和变化桥/);
  assert.doesNotMatch(client, /支持 CSV、XLS、XLSX。数据仅保留在当前页面会话中。/);
  assert.doesNotMatch(client, /当前为会话内分析/);
  assert.doesNotMatch(client, /finance-ai-data-status/);
  assert.doesNotMatch(client, /等待上传经营明细/);
  assert.doesNotMatch(client, /finance-ai-composer-status/);
  assert.doesNotMatch(client, />等待上传</);
  assert.doesNotMatch(client, /上传后可以问：哪些国家拉低了单车边际/);
  assert.match(client, /5月各大区销量预算实际对比/);
  assert.match(client, /巴西单车边际变化归因桥/);
  assert.match(client, /5月边际总额环比变化桥/);
  assert.match(client, /finance-ai-demo-effect-button/);
  assert.match(client, /查看示例效果/);
  assert.match(client, /href="\/finance\/finance-ai-assistant\/demo"/);
  assert.doesNotMatch(styles, /\.finance-ai-access-gate/);
  assert.doesNotMatch(styles, /\.finance-ai-access-card/);
  assert.doesNotMatch(styles, /\.finance-ai-access-form/);
  assert.match(client, /finance-ai-empty-preview-chart/);
  assert.match(client, /handleWorkbookDrop/);
  assert.match(client, /onDrop=\{handleWorkbookDrop\}/);
  assert.match(client, /onDragOver=\{handleWorkbookDragOver\}/);
  assert.match(client, /\{workbook \? \(\s*<section className="finance-ai-chat"/);
  assert.doesNotMatch(client, /EXAMPLE_CONVERSATION/);
  assert.doesNotMatch(client, /finance-ai-example-dialogue/);
  assert.doesNotMatch(client, /泰国有没有卖 S56EV/);
  assert.match(client, /if \(!workbook\) \{[\s\S]*window\.scrollTo\(\{ top: 0, left: 0, behavior: "auto" \}\)/);
  assert.match(client, /downloadSampleTemplate/);
  assert.match(client, /finance\/templates\.js/);
  assert.match(client, /OPERATING_DETAIL_SCENARIO_SHEET_HEADERS/);
  assert.match(client, /getBudgetScenarioSheetTemplateRows/);
  assert.match(client, /getBudgetScenarioSheetTemplateRows\("actual",\s*"finance-ai-assistant"\)/);
  assert.match(client, /OPERATING_DETAIL_FIELD_DICTIONARY_ROWS/);
  assert.match(client, /SCENARIO_SHEET_HEADERS/);
  assert.match(client, /book_append_sheet\(workbook,\s*actualWorksheet,\s*"实际"\)/);
  assert.match(client, /book_append_sheet\(workbook,\s*budgetWorksheet,\s*"预算"\)/);
  assert.match(client, /book_append_sheet\(workbook,\s*readmeWorksheet,\s*"填表说明"\)/);
  assert.match(client, /book_append_sheet\(workbook,\s*dictionaryWorksheet,\s*"字段字典"\)/);
  assert.match(client, /link\.download = "财务分析AI助手经营明细模板\.xlsx"/);
  assert.match(client, /finance-ai-empty-state/);
  assert.doesNotMatch(client, /X-Finance-AI-Access/);
  assert.doesNotMatch(client, /next\/image/);
  assert.match(client, /finance-ai-assistant-avatar\.webp/);
  assert.doesNotMatch(
    client,
    /<img src=\{ASSISTANT_PREVIEW_IMAGE\}/,
    "the chat avatar should not crop the finance model preview image"
  );
  assert.match(client, /finance-ai-composer-dock/);
  assert.match(client, /\{workbook \? \(\s*<div className="finance-ai-composer-dock">/);
  assert.match(client, /computedModules/);
  assert.match(client, /chartCards/);
  assert.match(client, /resolveFinanceActionFilterMembers/);
  assert.match(client, /resolveFinanceActionFilterMembers\(rows, schema, plan\.modules, question\)/);
  assert.match(client, /filterResolution\.ok/);
  assert.doesNotMatch(client, /AI 计划没有通过校验/);
  assert.match(client, /throw new Error\(filterResolution\.message\)/);
  assert.doesNotMatch(client, /<p>\{message\.text\}<\/p>/);
  assert.match(styles, /\.finance-ai-page\s*\{[\s\S]*background:\s*var\(--finance-ai-page-surface\)/s);
  assert.doesNotMatch(styles, /\.finance-ai-access-gate/);
  assert.doesNotMatch(styles, /\.finance-ai-example-dialogue/);
  assert.doesNotMatch(styles, /\.finance-ai-example-list/);
  assert.match(styles, /\.finance-ai-assistant-panel/);
  assert.match(styles, /\.finance-ai-assistant-panel\s*\{[\s\S]*border:\s*0/s);
  assert.doesNotMatch(financeAIPageBlock, /(^|\n)\s*height:\s*100dvh/);
  assert.match(financeAIPageBlock, /overflow:\s*visible/);
  assert.match(financeAIChatBlock, /overflow-y:\s*visible/);
  assert.match(financeAIChatBlock, /overflow-x:\s*clip/);
  assert.match(financeAIComposerDockBlock, /position:\s*sticky/);
  assert.match(financeAIComposerDockBlock, /bottom:\s*0/);
  assert.match(styles, /\.finance-ai-composer-dock\s*\{[\s\S]*flex:\s*0 0 auto/s);
  assert.match(styles, /\.finance-ai-avatar-mini/);
  assert.match(styles, /\.finance-ai-thinking/);
  assert.match(styles, /\.finance-ai-message\.is-user\s+\.finance-ai-message-bubble/);
  assert.match(styles, /\.finance-ai-message\.is-user\s+\.finance-ai-message-bubble\s*\{[\s\S]*margin-left:\s*auto/s);
  assert.match(styles, /\.finance-ai-message\.is-user\s+\.finance-ai-message-bubble\s*\{[\s\S]*width:\s*fit-content/s);
  assert.match(styles, /\.finance-ai-message\.is-user\s+\.finance-ai-message-bubble\s*\{[\s\S]*max-width:\s*min\(620px,\s*82%\)/s);
  assert.doesNotMatch(styles, /\.finance-ai-message\.is-user\s+\.finance-ai-message-bubble\s*\{[^}]*\n\s*width:\s*min\(620px,\s*82%\)/s);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*\.finance-ai-message\.is-user\s+\.finance-ai-message-bubble\s*\{[\s\S]*max-width:\s*min\(calc\(100%\s*-\s*var\(--finance-ai-mobile-avatar-gutter\)\s*-\s*32px\),\s*78%\)/s);
  assert.match(styles, /\.finance-ai-empty-state\s*\{[\s\S]*place-items:\s*start\s+center/s);
  assert.match(styles, /\.finance-ai-empty-state\s*\{[\s\S]*align-items:\s*start/s);
  assert.match(styles, /\.finance-ai-empty-state\s*\{[\s\S]*justify-items:\s*center/s);
  assert.match(styles, /\.finance-ai-upload-workbench\s*\{[\s\S]*grid-template-columns:\s*minmax\(0,\s*1\.35fr\)\s+minmax\(320px,\s*0\.8fr\)/s);
  assert.match(styles, /\.finance-ai-upload-dropzone/);
  assert.match(styles, /\.finance-ai-empty-state\s*\{[\s\S]*padding:\s*clamp\(16px,\s*4vh,\s*34px\)\s+22px\s+24px/s);
  assert.match(styles, /\.finance-ai-upload-main\s*\{[\s\S]*display:\s*flex/s);
  assert.doesNotMatch(styles, /\.finance-ai-upload-footnote/);
  assert.match(styles, /\.finance-ai-upload-preview-list/);
  assert.match(styles, /\.finance-ai-upload-preview-list\s+\.finance-chart-accessibility\s*\{[\s\S]*display:\s*none/s);
  assert.doesNotMatch(styles, /\.finance-ai-composer\.has-upload-status/);
  assert.doesNotMatch(styles, /\.finance-ai-composer-status/);
  assert.doesNotMatch(styles, /\.finance-ai-composer-divider/);
  assert.match(financeAIMobileUploadPreviewBlock, /display:\s*none/);
  assert.match(styles, /\.finance-ai-empty-preview-card/);
  assert.match(styles, /\.finance-ai-empty-preview-chart/);
  assert.doesNotMatch(styles, /finance-ai-data-status/);
  assert.match(styles, /\.finance-ai-composer\s*\{[\s\S]*border-radius:\s*26px/s);
});

test("finance AI assistant composer accepts long multi-line questions gracefully", async () => {
  const client = await readProjectFile("src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx");
  const styles = await readRouteStylesheets("financeAi");

  assert.match(client, /function resizeFinanceAIQuestionInput\(/);
  assert.match(client, /const questionInputRef = useRef<HTMLTextAreaElement \| null>\(null\)/);
  assert.match(client, /<textarea[\s\S]*className="finance-ai-question-input"[\s\S]*rows=\{1\}/);
  assert.match(client, /onKeyDown=\{\(event\) => \{[\s\S]*event\.key === "Enter" && !event\.shiftKey[\s\S]*void handleSubmit\(\)/);
  assert.doesNotMatch(client, /<input[\s\S]{0,240}value=\{input\}/);
  assert.match(styles, /\.finance-ai-question-input\s*\{[\s\S]*min-height:\s*26px/s);
  assert.match(styles, /\.finance-ai-question-input\s*\{[\s\S]*max-height:\s*128px/s);
  assert.match(styles, /\.finance-ai-question-input\s*\{[\s\S]*overflow-y:\s*auto/s);
  assert.match(styles, /\.finance-ai-question-input\s*\{[\s\S]*resize:\s*none/s);
});

test("finance AI assistant mobile chat balances assistant avatar and user bubble gutters", async () => {
  const styles = await readRouteStylesheets("financeAi");

  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*--finance-ai-mobile-avatar-gutter:\s*41px/s);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*--finance-ai-mobile-assistant-right-gutter:\s*24px/s);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*\.finance-ai-message\.is-assistant\s*\{[\s\S]*padding-right:\s*var\(--finance-ai-mobile-assistant-right-gutter\)/s);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*\.finance-ai-message\.is-user::after\s*\{[\s\S]*content:\s*""/s);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*\.finance-ai-message\.is-user::after\s*\{[\s\S]*flex:\s*0\s+0\s+32px/s);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*\.finance-ai-message\.is-user\s+\.finance-ai-message-bubble\s*\{[\s\S]*max-width:\s*min\(calc\(100%\s*-\s*var\(--finance-ai-mobile-avatar-gutter\)\s*-\s*32px\),\s*78%\)/s);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*\.finance-ai-message\.is-assistant\s+\.finance-ai-message-bubble\s*\{[\s\S]*width:\s*calc\(100%\s*-\s*var\(--finance-ai-mobile-avatar-gutter\)\)/s);
  assert.match(styles, /@media \(max-width:\s*760px\)[\s\S]*\.finance-ai-assistant-panel:not\(\.is-ready\)\s+\.finance-ai-chat-header\s*\{[\s\S]*padding-top:\s*70px/s);
});
