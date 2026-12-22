# 财务模型清单

最后核对时间：2026-12-22

这份文档用于记录当前财务模型库里的模型入口、源码位置、已设计的可视化图表和交互模式。只要财务模型内容发生实质变化，都要同步更新这份文档，包括新增、删除、重命名、迁移模型，增加或移除图表，调整交互方式，调整内测门禁，调整上传模板，或修改模型库元数据。

主要源码入口：

- `src/lib/finance/model-registry.json`：财务模型库卡片、标题、摘要、路由和状态。
- `src/app/finance/page.tsx`：财务模型目录页。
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
| BC 经济性分析 | `/checkmi/` | `public/checkmi/`（独立项目的构建产物） | 已上线，不被搜索引擎收录 |
| 部门预算看板 | `/design/` | `tool-sources/budget-dashboard/` → `public/design/index.html` | 已上线，模拟数据 |
| 图表制作工具 | `/charts/` | `public/charts/index.html` | 已上线，虚构示例数据 |

后三个是独立静态页面：登记项带 `standalone: true`，模型库用普通链接整页打开。`noindex: true` 的模型只进模型库，不进 sitemap 和 llms.txt。

## 模型明细

### 图表制作工具（独立静态页面）

`/charts/` 直接展示 `public/charts/index.html`，即用户自己维护的单文件工具“图表工坊”，当前为 V1.1，2026-12-22 加入。左侧是仿 Excel 的数据表（支持公式、粘贴和每列用途），右侧实时出图；共 16 种图表，分对比、构成、变化、矩阵和分布五组，可改主题、配色、画布和文字，导出 PNG，或用 JSON 备份。

没有外部依赖和网络请求，图表保存在浏览器的 IndexedDB 与 localStorage。更新版本时用新文件原样覆盖 `public/charts/index.html`，并同步改 `e2e/runtime-regressions.spec.ts` 里的页面标题；不要在站内直接改这个文件。

### 部门预算看板（独立静态页面）

`/design/` 直接展示 `public/design/index.html`。当前使用 2026-11-29 的模拟快照，共 88 个预算条目。可按年度、专业组和项目查看验收预算与实绩，沿条目查看生命周期 BR、合同和验收流水，并复制表格到 Excel。

源码在 `tool-sources/budget-dashboard/`。修改其中的 `src/` 后运行 `npm run build:budget`，构建会直接覆盖 `public/design/index.html`；再运行 `npm run test:budget` 做浏览器回归（需要本机 Google Chrome）。口径和修改入口见该目录的 `README.md`。

### BC 经济性分析（独立静态页面）

- 路径：`/checkmi/`，2026-12-16 起加入 `/finance` 模型库。页面仍带 `X-Robots-Tag: noindex`，不进 sitemap 和 llms.txt。2026-12-22 起按用户要求在首页占一屏。
- 2026-12-23 起含海外损益与版本比较，已取消“下载项目 / 打开项目”和基础数据生成；以下旧说明与 `docs/checkmi-maintenance.md` 首节冲突时，以后者为准。
- 来源：独立 BC 经济性看板的已验证产物，位于 `public/checkmi/`；原始 Excel 保留在源项目。维护方式见 `docs/checkmi-maintenance.md`，版本与文件哈希见 `docs/checkmi-release.json`。
- 业务链路：销量与单价 → 净收入 → 毛利 → EBIT → 年度所得税与净利润。固定制造、研发与固定销交服按选择的总额、单车或费率假设计算，集团分摊始终计入；与本站其他财务模型保持独立。
- 总览：先以三行浅色高亮文字列出期间/情景、销量/加权售价/BOM、研发/销交服/固定制造费用，小金额自动切换万元/元，不展示投资总额或大数字卡片。随后为四项经营指标、版型贡献、生命周期表现、版型比较和连续损益瀑布。
- 编辑与情景：“科目与数据”合并科目公式和上传数据编辑，版型/年度分开选择，按科目提供单车金额、费率、关税税基及总额分摊；分摊预算属于该版型该年度，零销量保留总额。汇总自动计算并可跳转构成，草稿跨页保留，未保存时阻止下载/打开项目及换底表。支持恢复上传原始值；已存情景保留独立底表快照，可保存超过4个，图上最多选4个。总览、比较及损益使用相同当前查看范围，并明确历史底表版本。
- 批量调整：科目与数据内跨版型/年度选择，多个科目可改为目标、增减或按百分比调整，支持业务金额、费率及范围总预算；预算只分配一次。默认保护人工修改，预览后一次保存，当前会话可撤销上一批；原始上传和已存情景保留。变动销交服支持明确按净收入费率计算。
- 数据与保存：公开入口为上传损益表及待接入规则的“基础数据生成损益”；后者尚不能生成，普通用户不上传Mapping。旧标准底表/原Excel/CSV/JSON兼容保留。通过“下载项目 / 打开项目”保存恢复底表、原始值、参数、Mix、情景及筛选；上传数据仍在本地处理，关闭页面前应下载项目。示例为2027—2031五年，现金流为独立快照。
- 导出：Excel保留空值、实际零值和长版型名，可导出当前损益及完整模板；Excel结果不替代项目文件。现金流及来源差异按业务文档解释。
- 科目费率：成本费用、收入抵减及上传新增明细可选单车金额或费率；系统推荐并允许改选净收入、含税售价或BOM绝对值，税费原公式保留，循环与缺失分母阻断。批量调整与项目保存共用此口径；预算内费率明细联动，固定余额保留。界面采用紧凑行、可展开计算依据及底部保存区。
- 业务文档：`public/checkmi/业务逻辑说明.md`（1.88），与源项目同步。

### 单车指标变动归因模型

字段字典指定的分母同时决定计算与指标名称。门店编码等数字维度保留为维度；重新上传的文件通过两期校验后才替换现有分析。

- 源码：`src/app/finance/margin-analysis/page.tsx`、`public/tools/margin-analysis/index.html`、`public/tools/margin-analysis/app.js`、`public/tools/margin-analysis/styles.css`
- 路由：`/finance/margin-analysis`
- 用途：比较两期单车指标变化，并拆解为结构效应和费率效应；默认以销量为分母，也支持通过 Excel 字段字典分析毛利/净收入等分子/分母型指标。

已设计图表：

- 每个启用下钻层级都会动态生成一张归因瀑布图。
- 瀑布图展示基期指标、各维度成员总贡献、可选「其他」项和当期指标；用户可选择单车/单位指标或比率指标，比率指标按分子/分母展示并使用百分比。
- 每个层级配套一张可折叠明细表，包含基期/当期分母、基期/当期占比、基期/当期指标、结构效应、费率效应和总贡献。

交互模式：

- 静态工具通过 `public/tools/margin-analysis/index.html` iframe 加载。
- 支持上传 CSV/XLS/XLSX 或加载示例数据。
- 支持 CSV/XLSX 示例格式下载；模板族为 `operating-detail`，用共享故事中 2026 年 5 至 6 月的成对经营明细选择基期和当期，单车归因不需要预算/实际 Sheet。
- CSV 使用 RFC 4180 状态机，支持 BOM、CRLF、单元格内换行、转义引号和尾部空列，并限制文件、行、列和单元格规模。
- CSV 第 1 行直接是字段名；Excel 包含 `经营明细`、`填表说明`、`字段字典`，字段字典默认销量为分母、净收入/成本/边际为分子。上传仍兼容包含 `指标角色` 行或旧版 `指标总额` 列的文件。
- 期间统一规范为 `YYYY-MM`，支持日期单元格及常见年月写法；默认选择数据中最近两期。
- 月份和每个业务维度在计算前必须填写完整；分母和指标列区分合法、空白、非法，明确填写的 0 在销量、收入、成本、边际等列中均为合法值，全零业务行也会保留。行级分母/销量空白继续按 0 处理，允许有金额的附属行并入同维度汇总；上传问题会用居中弹窗显示来源行列，不再只在侧栏短暂提示。
- 选择单位名称、分析指标、显示格式和归因模式；显示格式支持常规数值和百分比。
- 可拖动维度卡片，或用首位 / 上移 / 下移 / 末位按钮调整下钻层级；键盘移动后会播报新位置，也可移除不需要的维度。
- 桌面端拖动绿色「基准」条切换影响基准；移动端点击路径卡片切换影响基准。
- 维度筛选使用类似 Excel 的多选筛选器。
- 瀑布图支持悬停卡片、点击/触控下钻、触控明细卡和空白处关闭。
- 图表交互说明位于底部折叠区，和归因口径、模式说明并列。
- 明细表支持列筛选、排序、复制当前表格和导出当前表格。
- 每层归因瀑布图会同步说明基期、当期、总变动和最大影响项，并通过 `aria-describedby` 关联既有归因明细表。
- 维度聚合使用 `Map`，安全保留 `__proto__`、`constructor`、数值零等合法值；零销量时单位指标显示 `—`，图表单位由当前指标决定，不默认使用人民币。
- 图表上方有“归因总览”：基期 → 结构效应 → 费率效应 → 当期四段桥（按第一个下钻维度），一句话说明主要来源，以及“各维度结构/费率/最大影响项”表，点击行跳到对应维度图表。
- 瀑布图纵轴按变动幅度收窄，贡献极小的项标“≈0”而不是“+0”；横轴标签在类别较少时水平显示，手机端加大倾角避免重叠。

## 共享交互约定

- 财务工具应当像实用的 BP / 经营分析工具，而不是装饰性演示页面。
- 标准全屏模型布局是克制的左侧控制台 + 右侧滚动分析画布。
- 移动端控制台默认折叠，必须有清晰的顶部控制按钮，并能通过遮罩或右侧空白区域关闭。
- 除非确实能提升业务工作流，否则 Plotly modebar、滚轮缩放和自由拖拽都应保持隐藏。
- 优先把上传、示例/模板文件、指标选择、期间/月度选择、维度筛选和下钻作为主要交互。
- 用户上传的维度和用户编辑过的业务名称要能进入图表和表格，不要被内部字段名覆盖。
- 手机端工作台顶部有一条渐隐遮罩（`public/tools/margin-analysis/styles.css`），滚动内容从“控制台 / 返回”按钮下方淡出，不再和图表标题重叠。

### /checkmi 本轮更新 · 2026-09-07

- 全局默认之外，可按年度、车型或车型年度设置量价成本假设。局部项替换同项全局值；经营汇总、MIX、保本点与损益同步。
- 保存情景前填写名称，图例、瀑布图与明细使用同一名称；情景保留并可恢复局部假设。损益 Excel 在口径与参数页列出相关局部值。
- 盈亏平衡页调整为销量与保本点对比、年度基线与调整后 EBIT 对比、核对表及可展开口径。
- 车型年度折线与年度柱状联动目前仅为待评审方案，未上线。独立访问路径、原有公开范围和无首页入口约定不变。

### /checkmi 车型对比与批量调参 · 2026-09-07

车型年度折线、年度车型柱状对比和数值下钻已上线，入口为车型分析页顶部及经营总览的车型对比按钮。指标可切换EBIT总额、单车EBIT、毛利率、净收入、销量；原值与调整后可切换。局部假设支持同时勾选多款车型及多个年度，滑块和手填与全局一致。

### /checkmi 逐车型独立幅度与总量 Mix · 2026-09-07

经营参数默认逐车型分行，支持同一指标对A、B设置不同幅度，也可按车型年度展开。新增“总量与 Mix”：明确项目、国家、阀点、年度范围，固定整数总销量，调整一款车型占比后，其余未锁定车型按当前占比分摊；锁定占比保持不变。经营总览、车型对比、损益、保本点和已存情景共享分配结果；Excel列出相关车型年度分配台数。入口仍仅为独立 /checkmi/ 路径。


顶部还可独立选择展示情景和对照情景，直接在经营总览、车型分析、盈亏平衡和损益表比较两套已存方案。两套假设在同一查看范围下重算；查看不覆盖当前编辑，独立情景比较页仍保留各方案原保存范围。Excel使用实际情景名称并记录差额双方参数。


### /checkmi 调参交互精简 · 2026-09-07

不再逐车型铺开行，也无需切换指标。展开参数即显示六项滑块和手填，默认全局，按需切换车型／年度；已调整车型用快捷标签保留并可直接返回。总量与Mix默认折叠；既有独立幅度、固定总量、全页情景对照和损益导出规则保持。

### Checkmi revision 16

Hidden standalone route still has no catalog/navigation entry. Scenario names now default automatically when blank. The P&L toolbar directly selects any saved scenario and exports its exact assumptions/results; difference mode selects two scenarios. The break-even page and overview card have been removed. Only `/checkmi/` is synchronized; ChatGPT Sites remains unchanged.

### Checkmi revision 17

The overview break-even widget is restored while its standalone page stays removed. Scenario pair selectors sit at the right of the scope filters. Remove the portfolio supporting disclosure and group scenario-profit bars by account (EBIT, net profit). No catalog entry; personal route only.

### Checkmi revision 18

Compact Mix total/year controls and model rows; lifecycle total bars now carry matching annual unit-profit lines. Group allocation always enters EBIT in all scenarios; special adjustments contains fixed-cost mode, income tax and an inactive tariff-rate placeholder. Business logic and XLSX conventions are synchronized. The route remains direct-only, with no catalog or homepage entry.

### Checkmi revision 19

Sales Quantity edits the active Mix total directly; year/model target selectors are always visible, Mix uses compact multi-column model cards, and all annual line charts use smooth connections through original values. Preserve the direct-only personal route, immutable saved scenarios and existing economic rules.

Default checkmi operating demo now varies by year/model while retaining 1.15m lifecycle vehicles. Price/cost variations feed the same economics engine. It is explicitly demo data; original Excel, imports and cash snapshots are unchanged.

## Checkmi revision 20

Lifecycle axes now use explicit zero-inclusive nice ticks and padding, formatted labels and measured-label gutters; raw maxima no longer clip. Demo quantity profiles stay unchanged while price/BOM/expense paths become gradual; unit EBIT is approximately 3149/3595/3888/3793/3461 yuan. Values still flow through the same engine and P&L, with original Excel, imports and cash snapshots untouched. Business documentation is synchronized. Publish only the existing direct /checkmi/ route without adding navigation; Sites stays unchanged.

## Checkmi filter-aware charts · revision 21

Single-year overview hides unchanged lifecycle metrics while retaining actual scenario/unit differences. Model/scenario annual lines hide without two effective years; model bars and scenario profit bars/waterfalls preserve meaningful cross-category comparison. One-model bars also hide, leaving the full numeric matrix and P&L drilldown. Hidden slots collapse, expanded scopes restore charts, and no filters, assumptions or snapshots reset. Saved scenarios retain their captured scope; cash remains independent. Business/Agent docs are synchronized; publish only the existing direct /checkmi/ route without navigation entries or Sites updates.

## Checkmi break-even arrow · revision 22

The overview threshold now shows reference vehicles → selected vehicles with actual scenario names and a signed vehicle-count difference. Both sides use the same filtered records but their own drivers/effective local and Mix assumptions. Round display counts to integer vehicles; displayed delta equals displayed right minus left, with raw thresholds unchanged. Unavailable/unit-mode sides remain gaps and suppress the delta. Remove the obsolete ratio track; retain adjustment action and all financial/P&L/cash rules. Business and Agent documents are synchronized; publish only direct /checkmi/ without a navigation entry or Sites update.

## Conditional checkmi break-even comparison · revision 23

Unchanged effective assumptions show the original single break-even volume with its ratio track and scenario quantity. Only differing assumptions in the current view activate the reference → selected comparison; restoring equivalent settings automatically returns to the plain view. Mix quantity priority and scoped overrides are honored, with existing economics/P&L/cash semantics unchanged. Business doc 1.23 is included; personal /checkmi/ remains direct-only without Sites synchronization.

## Checkmi operating income/cost bridges · revision 24

The direct checkmi overview now has three connected account bridges: tax-inclusive MSRP sales amount → net revenue → gross → EBIT. The first two are new cards using the existing visual format, scoped selected-scenario ledger and cost totals, with consistent labels and live assumption/filter updates. One-year scopes remain meaningful; zero-volume fixed losses and original source residuals are retained. Business doc 1.24 covers the calculation sequence and P&L dependencies. Keep the route outside the public model catalog and navigation; no Sites update.

## Checkmi annual ledger summaries · revision 25

The P&L's second column grouping now summarizes years across selected models instead of separate model-year columns, with annual weighted amounts and matching styled Excel export. MSRP-to-net-revenue now shows available points benefits, showroom discounts, financing and purchase-tax subsidies, other deductions and any unallocated balance. The source financial engine and drilldown remain unchanged. Business doc1.25 is included; keep /checkmi/ direct-only without navigation/catalog entries or Sites synchronization.

## Checkmi parent accounts and detail composition · revision 26

The three overview waterfalls now keep major accounts on the main chart. Hover/click opens signed horizontal detail stacks with matching account names and yuan amounts, including reconciled unallocated balances. Detail follows the displayed scenario and filters; parent totals/P&L exports keep the same values. Annual ledger grouping remains available. Business doc1.26 is included; /checkmi/ stays direct-only without navigation/catalog entries or Sites synchronization.

## Checkmi sorted composition and short chart motion · revision 27

Overview hover detail uses亿元 consistently, sorted vertical segments, amounts on the column and names at right. Each chart page shows its bars and smooth lines with a concurrent0.75-second entry reveal; reduced-motion preference skips it. Source economics, annual P&L and Excel exports are unchanged. Business doc1.27 is included; keep /checkmi/ direct-only without catalog/navigation entries or Sites synchronization.

## Checkmi line-marker synchronization and hover polish · revision 28

Line points and paths now enter together in0.75seconds, including model symbols and hover highlights. The overview waterfall's vertical detail uses muted tones and direct labels; small accounts remain proportional with aligned annotations below the column. Business doc1.28 explains presentation order and unchanged financial dependencies. Keep /checkmi/ direct-only without catalog/navigation entries or Sites synchronization.

## Immediate waterfall hover detail · revision 29

Waterfall hover panels show the complete column and labels directly, without visual transitions. Main-chart synchronized motion and all business values remain. Business doc1.29 is included; /checkmi/ stays direct-only.

## Continuous MSRP-to-gross chart · revision 30

Overview now shows MSRP → net revenue → gross as one continuous chart, with net revenue retained once as a subtotal. The separate gross-to-EBIT chart remains. Waterfalls enter in account order and adapt to narrow containers without horizontal dragging; hover detail stays immediate. Business doc1.30 documents the sequence and unchanged operating dependencies. Keep /checkmi/ direct-only.

## No repeated total composition · revision 31

MSRP, net revenue, gross and EBIT total/subtotal bars now show their chart labels and amounts without duplicate hover detail. Deduction, cost and expense breakdowns remain available, using unchanged financial results and units. Business doc1.31 is included; /checkmi/ stays direct-only.

## Frozen parameter editing · revision 32

Expanded operating parameters remain with the top navigation and filters while the user scrolls result charts. Long settings scroll within the editor, keeping the collapse action and some results visible. P&L frozen headers automatically move below the expanded deck. Business doc1.32 describes this interaction; financial calculations, scenarios and exports are unchanged. Keep /checkmi/ direct-only.

## Model-analysis label · revision 33

The model/annual comparison page is now named 车型分析. Project filters still define the data scope; all model charts and operating calculations are unchanged. Business doc1.33 is included; /checkmi/ remains direct-only.

## Compact parameter save row · revision 34

The parameter editor now places scenario naming and saving at the top with model/year selection, keeping name and save button side by side on narrow screens. Reset and comparison access sit above the sliders, with no duplicated bottom rows. Frozen controls, default names and snapshot behavior are unchanged. Business doc1.34 is included; keep /checkmi/ direct-only.

## Smooth parameter section expansion · revision 35

Mix and special adjustments now stretch and contract over0.24seconds, moving surrounding content continuously and retaining entered settings. Reduced-motion preference skips the effect. Smooth interaction is recorded in source README and Agent guidance; business doc1.35 covers the unchanged calculation and save relationships. Keep /checkmi/ direct-only.


## Checkmi 车型年度 Mapping 实际生成 · revision89 · 2026-10-03

`/checkmi/` 保留上传损益，并将原预留入口接通为基础计划生成。维护侧把 Mapping 预装进完整项目；普通用户打开后上传车型、版型、年度、销量、售价及可选 BOM，按精确车型年度匹配，同车型年度各版型共享单车费用或费率。规则覆盖、版本、匹配及损益预览后应用到基础；缺失、重复、父子冲突、费率循环均拒绝。无规则时仅上传现成损益。

生成结果沿用单条/批量编辑及共享经营账本；项目保留原 Mapping 快照、人工修改和历史情景，配置更新不会静默重算历史。自定义明细可由维护规则声明；网页新增科目仍是后续范围。不内置实际小米业务费用，维护验证样例不进入网站产物。业务文档1.89；仅网页，EXE/DMG不更新，保留direct-only路由及独立BC模板族。


## Checkmi 项目文件内分层 Mapping · revision90 · 2026-10-04

当前车型名单为Modena、Lemans、Kunlun、Ultra；新基础计划和维护规则对这四个名称统一大小写/首尾空格，历史快照及版型不改写，其他旧车型兼容。Mapping 在完整项目state.mapping中编辑，网页只读并显示适用范围及实际匹配来源。每科目按项目通用→车型→车型年度→版型年度逐级覆盖；缺项继承、明确0覆盖，同范围同科目重复和最终父子冲突拒绝，不按文件顺序取值。

来源快照保存每科目规则ID/范围及全部有效贡献规则；修改配置不静默改旧数据或已存情景，重新接入基础计划核对后应用才生效。维护CLI输出可编辑缩进JSON。业务文档1.90，网页接入/生成预览和缺失提示同步当前范围语义，仅网页发布，不更新EXE/DMG。


## Checkmi 单车型项目与前置选择 · revision91 · 2026-10-04

用户澄清一个项目只测算一款车型及其版型/年度。基础损益导入和Mapping生成前先在网页选择Modena、Lemans、Kunlun或Ultra；选择随应用保存为项目属性，对标导入独立。基础计划和下载模板不再要求车型列；旧含车型输入须与选择一致，混合或其他车型整批拒绝。Mapping库可包含多车型，但一次生成只用项目所选车型及通用规则。页面版型名称不再重复车型，顶部统一标明项目车型。

换选使旧预览/读取失效，关闭不提交选择，应用才连同基础原子更新；保存恢复含车型，明确绑定的基础/原值/情景快照不得与车型冲突，独立对标不受限。旧未绑定项目继续可读，后续替换/生成时先选择。业务文档1.91；仅网页，不更新EXE/DMG。
