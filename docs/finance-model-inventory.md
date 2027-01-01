# 财务模型清单

最后核对时间：2026-12-27

这份文档用于记录当前财务模型库里的模型入口、源码位置、已设计的可视化图表和交互模式。只要财务模型内容发生实质变化，都要同步更新这份文档，包括新增、删除、重命名、迁移模型，增加或移除图表，调整交互方式，调整内测门禁，调整上传模板，或修改模型库元数据。

主要源码入口：

- `src/lib/finance/model-registry.json`：标题、摘要、路由，以及它在财务模型页的短名字和一句说明。
- `public/images/product-stage/*-preview.webp`：财务模型页那块屏幕上的预览图，都截自真实界面，1.6:1。改了模型界面后用 `scripts/capture-previews.mjs` 重拍。
- `src/app/finance/page.tsx`：财务模型页，一次亮一个模型的界面，滚轮循环切换（`src/components/sea/`）。
- `src/app/finance/*`：各个财务模型的路由页面。
- `public/tools/margin-analysis/*`：单车指标变动归因模型的静态工具文件，由 `/finance/margin-analysis` 路由通过 iframe 加载。
- `public/tools/shared/operating-detail-templates.js`：经营明细的表头、示例数据和填表说明，单车归因在用。
- `public/tools/shared/finance-core.js`：期间、数值、CSV 解析和指标聚合，单车归因在用。
- `docs/finance-template-system.md`：经营明细模板规则；改表头、示例数据或说明时先看这里。

同步要求：

- 改单个模型的图表、交互、上传模板或说明时，更新本文件。
- 改经营明细表头、示例数据或说明时，同时更新 `docs/finance-template-system.md`。

## 当前财务模型目录

当前 `/finance` 模型库共有 4 个入口。预算实际对比、分月趋势、利润质量诊断、利润敏感性和财务分析 AI 助手于 2026-12-22 下线，Perspective BI 于 2026-10-04 下线，旧地址都重定向到 `/finance`：

| 模型 | 路由 | 主要源码 | 状态 |
| --- | --- | --- | --- |
| 单车指标变动归因模型 | `/finance/margin-analysis` | `src/app/finance/margin-analysis/page.tsx` + `public/tools/margin-analysis/` | 已上线 |
| BC 经济性分析 | `/checkmi/` | `src/app/checkmi/page.tsx`（只有一句提示） | 展示，暂不公开发布 |
| 部门预算看板 | `/design/` | `tool-sources/budget-dashboard/` → `public/design/index.html` | 已上线，模拟数据 |
| 图表制作工具 | `/charts/` | `public/charts/index.html` | 已上线，虚构示例数据 |

后两个是独立静态页面：登记项带 `standalone: true`，模型库用普通链接整页打开。`noindex: true` 的模型只进模型库，不进 sitemap 和 llms.txt。

## 模型明细

### 图表制作工具（独立静态页面）

`/charts/` 直接展示 `public/charts/index.html`，即用户自己维护的单文件工具“图表工坊”，当前为 V1.1，2026-12-22 加入。左侧是仿 Excel 的数据表（支持公式、粘贴和每列用途），右侧实时出图；共 16 种图表，分对比、构成、变化、矩阵和分布五组，可改主题、配色、画布和文字，导出 PNG，或用 JSON 备份。

没有外部依赖和网络请求，图表保存在浏览器的 IndexedDB 与 localStorage。更新版本时用新文件原样覆盖 `public/charts/index.html`，并同步改 `e2e/runtime-regressions.spec.ts` 里的页面标题；不要在站内直接改这个文件。

### 部门预算看板（独立静态页面）

`/design/` 直接展示 `public/design/index.html`。当前使用 2026-11-29 的模拟快照，共 88 个预算条目。可按年度、项目和业务分类查看验收预算与实绩，用柱状图比较各业务分类，沿条目查看生命周期 BR、合同和验收流水，并复制表格到 Excel。

源码在 `tool-sources/budget-dashboard/`。修改其中的 `src/` 后运行 `npm run build:budget`，构建会直接覆盖 `public/design/index.html`；再运行 `npm run test:budget` 做浏览器回归（需要本机 Google Chrome）。口径和修改入口见该目录的 `README.md`。

### BC 经济性分析（暂不公开发布）

- 首页和 `/finance` 照常展示；`/checkmi/` 点开只有一句“暂不公开发布”，没有导航、按钮和密码（用户 2027-01-02 定的）。页面是 `src/app/checkmi/page.tsx`，不被搜索引擎收录。
- 模型的网页文件、业务说明和同步脚本已从本仓库删除。源码一直在用户本机的独立项目里，没有用户要求不要再放回来。

### 单车指标变动归因模型

字段字典指定的分母同时决定计算与指标名称。门店编码等数字维度保留为维度；重新上传的文件通过两期校验后才替换现有分析。

- 源码：`src/app/finance/margin-analysis/page.tsx`、`public/tools/margin-analysis/index.html`、`public/tools/margin-analysis/engine.js`、`public/tools/margin-analysis/app.js`、`public/tools/margin-analysis/styles.css`
- 路由：`/finance/margin-analysis`
- 用途：比较两期单车指标变化，并拆解为结构效应和费率效应；默认以销量为分母，也支持通过 Excel 字段字典分析毛利/净收入等分子/分母型指标。

页面（2026-12-23 改版，2026-12-25 统一配色）：

- 配色、宋体标题、白卡片、边框按钮和部门预算看板、BC 经济性分析用同一套；操作用陶土色，瀑布图拉低用陶土、拉高用柔蓝。蓝色不换成绿色，红绿色弱的人分不清绿和陶土。
- 标题直接给结论：指标从多少到多少，下一句说影响最大的一项；右侧三根小横条是结构、费率和合计，共用一条零线。
- 只有一张瀑布图，上方标签切换维度，每根柱子正下方就是它的结构、费率、占比和单位值，结构和费率按大小着色。超过 9 项时，影响小的合并为「其他」。首尾两根不从 0 画起时，下半截淡出并注明。
- 同一张图里小数位数一致，位数按最小的变动定，只影响显示，不影响计算和导出。
- 首次打开、下钻和切换时柱子有生长动画；系统设了“减少动态效果”就不播。
- 点柱子进入下一个维度，左上角路径可返回。下钻后可切换“看自身变动”和“看对整体的影响”；下钻两层以上可以把影响基准换成上面任意一层。某一期没有分母时自动看影响。
- 指标、期间、筛选在顶部；上传、模板、归因方式、单位名称、数值格式、字段用途和计算口径在“数据与设置”。
- “全部明细”可点表头排序，可复制或下载 CSV，导出的是未舍入的数值，并防止表格公式注入。
- 手机上，或者项目多到每根柱子不足 68 像素时，改为逐行横条，不需要左右滑动。

规则：

- `engine.js` 只管读文件和计算，不碰页面；`app.js` 只管界面。所有画面数字来自 `engine.js` 的 `analyze`。
- 支持 CSV/XLS/XLSX，也可以直接拖进页面。Excel 组件用到时才加载。CSV 兼容 UTF-8 和 GBK。
- CSV 第 1 行直接是字段名；Excel 模板包含 `经营明细`、`填表说明`、`字段字典`，字段字典默认销量为分母、净收入/成本/边际为分子。仍兼容 `指标角色` 行和旧版 `指标总额` 列。
- 分母是收入、成本这类金额时，默认按百分比显示，也可以手动切换。
- 期间统一为 `YYYY-MM`，默认比较最近两期。
- 月份和维度必须填写完整；明确填写的 0 合法；分母空白按 0 处理，允许只有金额的附属行。文件没通过检查时说明行列，并保留现有分析。
- 整列为空的字段、比率列和重复的单位值不参与计算，页面会说明，可在字段用途里改。

## 共享交互约定

- 财务工具应当像实用的 BP / 经营分析工具，而不是装饰性演示页面。
- 优先把上传、示例/模板文件、指标选择、期间/月度选择、维度筛选和下钻作为主要交互。
- 用户上传的维度和用户编辑过的业务名称要能进入图表和表格，不要被内部字段名覆盖。
