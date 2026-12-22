# 财务图表中枢

最后核对时间：2026-07-22

这份文档定义财务模型后续要收敛到的中枢系统。目标不是一次性重写所有页面，而是让重复的图表样式、计算口径和同步检查有一个共同来源。每次调整中枢图表、财务算法或模型图表组合，都要同步核对这里和 `docs/finance-model-inventory.md`。

## 中枢边界

计划中的中枢分两层：

- `src/lib/finance/core.ts`：Next 模型共用的字段角色识别、期间规范化、结构化数值解析和指标聚合入口。
- `public/tools/shared/finance-core.js`：静态工具使用的同构浏览器版本，同时承接 RFC 4180 CSV 状态机。
- `src/lib/finance/core/`：后续继续承接筛选聚合、单车指标、PVM 结构/费率效应、FBP 利润链和预算实际差异。
- `src/lib/finance/charts/`：统一 `FinanceChartSpec`、Plotly 主题、图表尺寸、移动端规则、瀑布桥、趋势图、热力图、气泡散点图、横向排名图、Pareto 排名、小多图趋势、系列柱状图和明细表协议。
- `src/lib/finance/chart-accessibility.ts`：从同一 Plotly trace 构建同步的结论和数据表，并把图表与文字替代通过 `aria-describedby` 关联。未命名 trace 不在结论里输出“系列 N”占位；散点按 `customdata[0]` 取业务名称，数值按量级保留位数。
- `src/lib/finance/plotly-layout.ts`：Plotly 3 不再接受字符串标题（`title: "亿元"`）和 `titlefont`，会静默丢弃。四个浏览器引擎和财务 AI 助手的所有 `Plotly.react` 都必须先经过 `normalizePlotlyLayout` / `normalizePlotlyTraces`，新图表也可以直接写 `{ text }` 形式。

当前中心化进度：

- `src/lib/finance/core.ts` 与 `public/tools/shared/finance-core.js` 已统一常见期间、有限数值、括号负数、百分号、万/亿倍率和 `sum / ratio / weighted_average / snapshot / non_aggregatable` 聚合语义。
- 字段角色识别已按显式角色、表头语义、样本类型的顺序执行；`margin-analysis`、`monthly-trend`、`profit-structure` 和 `business-analysis` 不再以销量列左右位置决定维度与指标。空白歧义字段会进入页面内确认区，确认前不计算。
- `margin-analysis` 已使用共享 RFC 4180 解析、最近两期默认选择、数值质量阻断和 `Map` 聚合；月份及每个业务维度均为必填，销量、收入、成本、边际等数值明确填写 0 时合法且全零业务行不被删除。行级分母/销量空白按 0 处理并允许金额并入同维度汇总，非法数值才阻断；上传校验错误通过居中弹窗展示来源行列，零销量单位指标返回未定义状态，通用指标展示不再假设人民币。
- `profit-structure` 对已知比率按分子/分母重算，NPS 等缺少底层计数的指标不生成伪合计，期末型指标取最新期间值。
- `src/lib/finance/charts/types.ts` 已承接 `FinanceChartSpec`、图表类型、明细表 variant/meta、直接图表输入和中心 builder 输入类型。
- `src/lib/finance/charts/index.ts` 已承接 `buildChartSpec`、`buildDirectChartSpec`、Plotly 主题、瀑布桥、趋势图、排名图、Pareto 排名、小多图趋势、热力图、气泡散点和明细表规格。
- `src/lib/finance-ai/charts.ts` 只保留兼容转发，旧 import 不再拥有单独图表实现。
- Business、Monthly、Profit Structure、Sensitivity 与 Finance AI 的 Plotly 渲染均从当前 trace 同步生成最高/最低结论和可折叠数据表；Margin 复用既有归因明细表并补同步结论与 `aria-describedby`，避免图表和替代表格使用两套计算口径。
- `tests/fixtures/finance-ai-chart-samples.ts` 为每种图表类型维护一份 `FinanceAIDirectChart` 示例输入，统一通过 `buildDirectChartSpec` 生成，只供测试覆盖图表中枢使用。
- `finance-ai-assistant` 当前已接入 `pareto_rank` 和 `small_multiples_trend`；其它财务模型暂不接入，等各模型的业务场景和交互位确认后再迁移。
- `src/lib/finance-ai/metrics.ts` 仍是待迁移的通用聚合、趋势、排名、期间桥和单车结构/费率效应种子。

## 模型依赖地图

| 模型 slug | 当前主要图表 | 应接入的中枢图表族 | 应接入的中枢算法 |
| --- | --- | --- | --- |
| business-analysis | KPI、维度预算实际瀑布、单车净收入 x 单车边际气泡图、利润变动桥、利润桥 | metric-card、waterfall-bridge、scatter-bubble | FBP 利润链、预算实际差异、维度下钻聚合 |
| margin-analysis | 多层级单车指标归因瀑布、归因明细表 | waterfall-bridge、detail-table | PVM 结构效应、PVM 费率效应、Top N + 其他 |
| finance-ai-assistant | 趋势、横向排名、Pareto 排名、小多图趋势、瀑布桥、分组/堆叠柱、热力图、气泡散点、明细表 | 全部中枢图表族的当前种子 | schema 推断、聚合、趋势、排名、期间桥、PVM |
| monthly-trend | 多指标趋势、同期对比、环比/同比线、结构趋势、同比/环比热力图 | trend-line、series-share、heatmap | 月份识别、跨年月份轴、环比/同比、Top N + 其他 |
| profit-structure | KPI、诊断结论、维度解释力横向条、结构质量气泡图、拖累贡献清单 | metric-card、bar-rank、scatter-bubble、detail-table | 单位质量、维度解释力、拖累贡献、组合粒度聚合 |
| sensitivity-analysis | KPI、Tornado 条形图、目标利润曲线、双变量热力图、边际瀑布、利润瀑布 | metric-card、tornado-bar、target-line、heatmap、waterfall-bridge | FBP 利润链、目标利润倒推、双变量矩阵 |
| checkmi | KPI、版型贡献表、生命周期表现、版型比较、损益瀑布、情景比较 | 不接入（独立项目自带图表） | 不接入（BC 测算引擎在源项目内） |
| budget-dashboard | 年度预算与 BR 卡片、月度验收柱图、项目对比、条目表 | 不接入（独立静态页面自带图表） | 不接入（浏览器内 SQLite 汇总） |
| chart-maker | 16 种可编辑图表，由用户自己的数据生成 | 不接入（独立静态页面自带 SVG 图表） | 不接入（只画图，不做财务计算） |

## 中枢改动同步规则

改中枢时先判断影响类型：

- 改 `FinanceChartSpec`、主题、颜色、单位缩放、移动端密度或 Plotly config：同步检查所有使用同一图表族的模型页面、演示页、预览图和图表合同测试；如果图表只接入了 AI 助手，先检查 `finance-ai-assistant`、图表示例 fixture 和合同测试，不默认扩散到其它模型。
- 改瀑布桥规则：同步检查 `business-analysis`、`margin-analysis`、`finance-ai-assistant`、`sensitivity-analysis`。
- 改 PVM 结构/费率效应：同步检查 `margin-analysis` 和 `finance-ai-assistant`，并用同一组输入验证两边结果一致。
- 改 FBP 利润链：同步检查 `business-analysis` 和 `sensitivity-analysis`，同时确认零值科目不会生成无意义柱子。
- 改期间、字段识别、数值解析、CSV 或指标聚合：同步检查 `business-analysis`、`margin-analysis`、`monthly-trend`、`profit-structure`、`finance-ai-assistant` 和所有上传模板说明。
- 改模型图表组合、交互模式或模板行为：同步更新 `docs/finance-model-inventory.md` 和本文件的模型依赖地图。

## 迁移顺序

1. 已完成：把 `FinanceChartSpec`、图表类型、Plotly 主题和渲染器从 `src/lib/finance-ai/` 提升到 `src/lib/finance/charts/`。
2. 已完成：将 Pareto 排名和小多图趋势加入中枢 direct chart 协议，并先接入财务分析 AI 助手。
3. 下一步：抽出 `waterfall-bridge`，让财务 AI、敏感性、预算实际先共用同一套桥图规格。
4. 抽出 `pvm.ts`，让单车归因和财务 AI 使用同一套结构效应 / 费率效应公式。
5. 抽出热力图、气泡散点、横向排名和 KPI 卡的模型接入规则。
6. 进行中：字段识别、字段映射确认、期间/数值解析和基础指标聚合已进入共享边界；下一步继续迁移 PVM / FBP 纯函数。

## AI 操作要求

后续 AI 修改财务模型时，必须先查本文件的模型依赖地图。若修改命中某个中枢图表族或中枢算法，要同步打开对应模型文件和测试，不能只改当前页面。
