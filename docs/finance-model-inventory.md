# 财务模型清单

最后核对时间：2026-12-22

这份文档用于记录当前财务模型库里的模型入口、源码位置、已设计的可视化图表和交互模式。只要财务模型内容发生实质变化，都要同步更新这份文档，包括新增、删除、重命名、迁移模型，增加或移除图表，调整交互方式，调整内测门禁，调整上传模板，或修改模型库元数据。

主要源码入口：

- `src/lib/finance/model-registry.json`：财务模型库卡片、标题、摘要、路由和状态。
- `src/app/finance/page.tsx`：财务模型目录页。
- `src/app/finance/*`：各个财务模型的路由页面。
- `public/tools/margin-analysis/*`：单车指标变动归因模型的静态工具文件，由 `/finance/margin-analysis` 路由通过 iframe 加载。
- `src/app/tools/finance-ai-assistant/*` 和 `src/lib/finance-ai/*`：财务分析 AI 助手的共享实现。
- `src/lib/finance/charts/*`：财务模型共用图表协议、Plotly 主题、图表 builder 和明细表 spec。
- `src/lib/finance/filters/*`：财务模型共用筛选状态、搜索、include/exclude 判断和级联筛选修剪。
- `public/tools/shared/operating-detail-templates.js`、`src/lib/finance/templates.js`：浏览器与 Next.js 共用的经营明细可见/内部表头、模型示例抽取、预算派生和模板族入口；除敏感性分析之外，当前模型默认复用 `operating-detail`。
- `src/lib/finance/template-workbook.ts`：经营明细模板共用的第 1 行表头、自动筛选、列宽、`填表说明` 和 `字段字典` 工作簿包装。
- `src/lib/finance/core.ts`、`public/tools/shared/finance-core.js`：共用字段角色、期间、数值、CSV 和指标聚合语义；静态 Margin 通过浏览器版本复用同一口径。
- `src/lib/finance/chart-accessibility.ts`：Business、Monthly、Profit Structure、Sensitivity 与 Finance AI 共用的 Plotly 文字结论和数据表生成器；静态 Margin 复用同一交互语义的本地结论层。
- `src/lib/finance/field-governance.ts`：Monthly、Profit Structure 与 Business Analysis 共用的安全字段映射确认面板；静态 Margin 使用相同交互语义的本地适配，不依赖字段位置推断。
- `src/lib/finance/browser-tool-loader.ts`、`src/lib/finance/browser-engine-lifecycle.ts`：四个旧式浏览器引擎的 typed 启动、vendor script 超时/重试和统一资源清理边界；工具壳卸载时必须调用引擎 `dispose()`。
- `docs/finance-chart-system.md`：财务图表中枢、共享算法边界和模型依赖地图；改图表中枢或共享计算口径时要先核对这里。
- `docs/finance-interaction-system.md`：财务交互中枢、筛选器/下钻/明细表筛选依赖地图；改筛选和下钻交互时要先核对这里。
- `docs/finance-template-system.md`：财务模板中枢、上传模板和示例数据依赖地图；改模板族、示例数据或默认加载数据时要先核对这里。

同步要求：

- 改单个模型的图表、交互、上传模板或说明时，更新本文件。
- 改中枢图表、Plotly 主题、`FinanceChartSpec`、PVM、FBP 利润链、字段识别或上传解析时，同时更新 `docs/finance-chart-system.md`，并检查依赖地图里受影响的模型。
- 改中枢筛选、级联筛选、维度下钻、明细表列筛选或字段治理时，同时更新 `docs/finance-interaction-system.md`，并检查依赖地图里受影响的模型。
- 改中枢模板族、经营明细通用表头、示例数据或默认加载数据时，同时更新 `docs/finance-template-system.md`，并检查同模板族模型。
- 用户可见经营明细不得出现 `数据口径`；预算/实际类模板必须使用独立的 `实际`、`预算` 工作表表达，内部归一化和旧格式兼容不得反向影响下载模板。
- 模板归属以 `docs/finance-template-system.md` 为准：预算实际、单车归因、月度趋势、利润质量和财务分析 AI 助手共用 `operating-detail`；利润敏感性分析使用 `profit-sensitivity-assumptions`。

## 当前财务模型目录

当前 `/finance` 模型库共有 9 个入口（Perspective BI 分析台已于 2026-10-04 下线，旧地址重定向到 `/finance`）：

| 模型 | 路由 | 主要源码 | 状态 |
| --- | --- | --- | --- |
| 预算实际对比模型 | `/finance/business-analysis` | `src/app/finance/business-analysis/` | 已上线 |
| 单车指标变动归因模型 | `/finance/margin-analysis` | `src/app/finance/margin-analysis/page.tsx` + `public/tools/margin-analysis/` | 已上线 |
| 财务分析 AI 助手 | `/finance/finance-ai-assistant` | `src/app/finance/finance-ai-assistant/page.tsx` + `src/app/tools/finance-ai-assistant/` | 公测中 |
| 分月指标趋势分析模型 | `/finance/monthly-trend` | `src/app/finance/monthly-trend/` | 已上线 |
| 多维利润质量诊断模型 | `/finance/profit-structure` | `src/app/finance/profit-structure/` | 测试中 |
| 利润敏感性分析 | `/finance/sensitivity-analysis` | `src/app/finance/sensitivity-analysis/` | 已上线 |
| BC 经济性分析 | `/checkmi/` | `public/checkmi/`（独立项目的构建产物） | 已上线，不被搜索引擎收录 |
| 部门预算看板 | `/design/` | `tool-sources/budget-dashboard/` → `public/design/index.html` | 已上线，模拟数据 |
| 图表制作工具 | `/charts/` | `public/charts/index.html` | 已上线，虚构示例数据 |

后三个是独立静态页面：登记项带 `standalone: true`，模型库用普通链接整页打开。`noindex: true` 的模型只进模型库和站内 AI 助手，不进 sitemap 和 llms.txt。

## 模型明细

### 图表制作工具（独立静态页面）

`/charts/` 直接展示 `public/charts/index.html`，即用户自己维护的单文件工具“图表工坊”，当前为 V1.1，2026-12-22 加入。左侧是仿 Excel 的数据表（支持公式、粘贴和每列用途），右侧实时出图；共 16 种图表，分对比、构成、变化、矩阵和分布五组，可改主题、配色、画布和文字，导出 PNG，或用 JSON 备份。

没有外部依赖和网络请求，图表保存在浏览器的 IndexedDB 与 localStorage。更新版本时用新文件原样覆盖 `public/charts/index.html`，并同步改 `e2e/runtime-regressions.spec.ts` 里的页面标题；不要在站内直接改这个文件。

### 部门预算看板（独立静态页面）

`/design/` 直接展示 `public/design/index.html`。当前使用 2026-11-29 的模拟快照，共 88 个预算条目。可按年度、专业组和项目查看验收预算与实绩，沿条目查看生命周期 BR、合同和验收流水，并复制表格到 Excel。

源码在 `tool-sources/budget-dashboard/`。修改其中的 `src/` 后运行 `npm run build:budget`，构建会直接覆盖 `public/design/index.html`；再运行 `npm run test:budget` 做浏览器回归（需要本机 Google Chrome）。口径和修改入口见该目录的 `README.md`。

### BC 经济性分析（独立静态页面）

- 路径：`/checkmi/`，2026-12-16 起加入 `/finance` 模型库。页面仍带 `X-Robots-Tag: noindex`，不进 sitemap 和 llms.txt。2026-12-22 起按用户要求在首页占一屏。
- 来源：独立 BC 经济性看板的已验证产物，位于 `public/checkmi/`；原始 Excel 保留在源项目。维护方式见 `docs/checkmi-maintenance.md`，版本与文件哈希见 `docs/checkmi-release.json`。
- 业务链路：销量与单价 → 净收入 → 毛利 → EBIT → 年度所得税与净利润。固定制造、研发与固定销交服按选择的总额、单车或费率假设计算，集团分摊始终计入；与本站其他财务模型保持独立。
- 总览：先以三行浅色高亮文字列出期间/情景、销量/加权售价/BOM、研发/销交服/固定制造费用，小金额自动切换万元/元，不展示投资总额或大数字卡片。随后为四项经营指标、版型贡献、生命周期表现、版型比较和连续损益瀑布。
- 编辑与情景：“科目与数据”合并科目公式和上传数据编辑，版型/年度分开选择，按科目提供单车金额、费率、关税税基及总额分摊；分摊预算属于该版型该年度，零销量保留总额。汇总自动计算并可跳转构成，草稿跨页保留，未保存时阻止下载/打开项目及换底表。支持恢复上传原始值；已存情景保留独立底表快照，可保存超过4个，图上最多选4个。总览、比较及损益使用相同当前查看范围，并明确历史底表版本。
- 批量调整：科目与数据内跨版型/年度选择，多个科目可改为目标、增减或按百分比调整，支持业务金额、费率及范围总预算；预算只分配一次。默认保护人工修改，预览后一次保存，当前会话可撤销上一批；原始上传和已存情景保留。变动销交服支持明确按净收入费率计算。
- 数据与保存：公开入口为上传损益表及待接入规则的“基础数据生成损益”；后者尚不能生成，普通用户不上传Mapping。旧标准底表/原Excel/CSV/JSON兼容保留。通过“下载项目 / 打开项目”保存恢复底表、原始值、参数、Mix、情景及筛选；上传数据仍在本地处理，关闭页面前应下载项目。示例为2027—2031五年，现金流为独立快照。
- 导出：Excel保留空值、实际零值和长版型名，可导出当前损益及完整模板；Excel结果不替代项目文件。现金流及来源差异按业务文档解释。
- 科目费率：成本费用、收入抵减及上传新增明细可选单车金额或费率；系统推荐并允许改选净收入、含税售价或BOM绝对值，税费原公式保留，循环与缺失分母阻断。批量调整与项目保存共用此口径；预算内费率明细联动，固定余额保留。界面采用紧凑行、可展开计算依据及底部保存区。
- 业务文档：`public/checkmi/业务逻辑说明.md`（1.88），与源项目同步。

### 预算实际对比模型

- 源码：`src/app/finance/business-analysis/BusinessAnalysisTool.tsx`、`src/app/finance/business-analysis/business-analysis-engine.js`、`src/app/finance/business-analysis/tool.css`
- 路由：`/finance/business-analysis`
- 用途：对比实际与预算下的销量、净收入、边际、固定扣减、利润贡献和利润总额，定位预算差异来源。

已设计图表：

- KPI 指标卡。
- 维度经营实绩瀑布图：从预算边际总额桥接到实际边际总额。
- 单车净收入 x 单车边际气泡散点图：横轴为单车净收入，纵轴为单车边际，气泡大小代表销量；悬停显示实际/预算销量、单车净收入和单车边际。
- 利润变动桥：从预算利润出发，按销量影响、单车净收入影响、单车材料成本影响、单车变动制造费用影响、单车变动销售费用影响和固定科目影响桥接到实际利润；维度筛选后固定科目不分摊，仅桥接预算边际到实际边际。
- 利润桥：从实际净收入出发，扣减成本和固定科目后得到实际利润。

交互模式：

- 左侧控制台 + 右侧滚动分析画布。
- 上传经营明细 CSV/XLS/XLSX，并在页面内维护边际以下固定科目和利润贡献科目。
- 经营行保留显式零边际，缺少边际时才按净收入和成本计算。旧版科目长表支持分行填写销量与单车值，按维度对齐上报利润，再结算总部固定科目。
- 上传前检查数值型业务字段；非空非法值会显示 Sheet、行号和列名并阻止计算，万/亿等单位后缀按真实倍率转换。
- 模板族为 `operating-detail`，Excel 模板通过 `实际`、`预算` 两个工作表表达对比口径；两表使用相同的第 1 行表头和业务键，上传后系统内部再归一化出实际/预算口径，固定科目仍由本模型的科目区维护。
- 支持示例数据和成对 Excel 模板下载；因 CSV 无法表达两张场景表，不提供 CSV 模板，但 CSV 上传继续兼容。
- 左侧将「下钻顺序」和「维度钻取」拆成两个轻量控制块；可拖动维度胶囊，或用首位 / 上移 / 下移 / 末位按钮调整顺序，键盘移动后会播报新位置。
- 维度经营实绩正文操作台只保留路径、当前层筛选、指标提示、退一层和清空下钻，避免重复的排序入口。
- 选择当前维度成员，点击瀑布柱下钻，用「退一层」返回上级。
- 当前层筛选的值清洗、搜索、反选、筛选命中和级联修剪复用 `src/lib/finance/filters/`。
- 每张 Plotly 图会按当前筛选后的同一组 trace 同步生成简短结论和可折叠数据表，并通过 `aria-describedby` 关联。
- 桌面端瀑布图支持悬停查看实际、预算、差异，并点击下钻。
- 移动端瀑布图支持点击柱子进入明细层，并通过触控返回卡回到图表。
- 支持重置筛选和导出摘要。
- 示例数据作为“经营明细”来源加载，左侧三行示例固定科目同时计入利润总额；之后点“应用科目”只重算固定科目，不会丢弃经营明细。上传时科目行与经营明细行分别解析后合并。
- 真实经营明细通过校验后，移除示例固定科目，保留用户已应用的手工科目。折叠控制台会移出键盘焦点顺序，重新展开后可用键盘操作。
- 预算为负（计划亏损）的指标卡不显示完成率，按差异方向标注“优于预算 / 差于预算”。金额格式只在整体为 0 时去掉负号。
- 预算为零时，完成率显示“不适用”，保留实际、预算与差额。预算为正而实际为零时，完成率为 0%。
- 利润变动桥和利润桥自动隐藏金额为 0 的步骤（例如模板未提供的变动制造/销售费用）；柱上只标金额，完整说明在悬浮提示中。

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
- 维度 Excel-style 筛选器是 `docs/finance-interaction-system.md` 的当前行为参考源。
- 瀑布图支持悬停卡片、点击/触控下钻、触控明细卡和空白处关闭。
- 图表交互说明位于底部折叠区，和归因口径、模式说明并列。
- 明细表支持列筛选、排序、复制当前表格和导出当前表格。
- 每层归因瀑布图会同步说明基期、当期、总变动和最大影响项，并通过 `aria-describedby` 关联既有归因明细表。
- 维度聚合使用 `Map`，安全保留 `__proto__`、`constructor`、数值零等合法值；零销量时单位指标显示 `—`，图表单位由当前指标决定，不默认使用人民币。
- 图表上方有“归因总览”：基期 → 结构效应 → 费率效应 → 当期四段桥（按第一个下钻维度），一句话说明主要来源，以及“各维度结构/费率/最大影响项”表，点击行跳到对应维度图表。
- 瀑布图纵轴按变动幅度收窄，贡献极小的项标“≈0”而不是“+0”；横轴标签在类别较少时水平显示，手机端加大倾角避免重叠。

### 财务分析 AI 助手

换工作簿或开启新对话会取消上一对话仍在进行的计划与解读，迟到的结果不会写入当前对话。

- 源码：`src/app/finance/finance-ai-assistant/page.tsx`、`src/app/tools/finance-ai-assistant/FinanceAIAssistantTool.tsx`、`src/lib/finance-ai/*`
- 路由：`/finance/finance-ai-assistant`
- 只读示例：`/finance/finance-ai-assistant/demo`
- 状态：公测中
- 用途：上传经营明细底稿后，通过连续聊天提出财务问题，并在回复中生成图表和可核对明细。

已设计图表：

- 趋势图。
- 横向排名图。
- Pareto 排名图：按维度排序并叠加累计占比，用于集中度、二八和主要贡献判断。
- 小多图趋势：按同一指标和同一尺度拆成多个维度成员趋势面板，用于替代拥挤的多线趋势图。
- 瀑布桥：支持两个期间之间的变化桥，也支持同一期间实际、预算、目标、预测等数据口径之间的差异桥；单车指标按结构效应和费率效应拆解。
- 分组柱状图：支持环比上期 / 本期对比，也支持实际、预算、目标等数据口径并列对比。
- 堆叠柱状图。
- 百分比堆叠柱状图。
- 热力图。
- 气泡散点图。
- 明细表：支持排名表、对比表、预算实际表、归因明细、异常清单和通用明细等业务类型。

交互模式：

- 公开访问，进入页面后可直接上传 CSV/XLS/XLSX；助手上传界面提供只读示例入口，示例页的区域、国家、车型、预算/实际、环比和归因数字全部由统一经营故事计算，不支持追问、编辑、上传或模型调用。
- 公开主接口不使用私有工具访问码；旧 Finance AI 专用 Access Route 已移除。AI API 使用生产 Upstash 限流、稳定公开错误契约和 Primary GPT → DeepSeek fallback 顺序。
- 工作簿、文件名及导入提示仅在页面使用。提问时发送问题和用于规划的字段信息，解读时发送相应汇总。换表或新建对话会取消旧调用。
- 指标卡、排名和明细按上一自然月计算环比。缺少整个月时标记不可计算，已上传月份中的新增和退出成员按相应指标的口径处理。
- 模板族为 `operating-detail`，与趋势、利润质量、BI 和预算实际共用经营明细事实表；Excel 模板通过 `实际`、`预算` 工作表表达场景，系统内部再归一化为分析口径，用户可见明细没有 `数据口径` 列。
- 上传前是左侧拖拽/按钮上传工作台，保留上传、下载示例格式和查看只读示例三个入口；桌面右侧展示三张示例图表缩略预览，手机端不展示这些预览图；底部输入条只保留“等待上传”小状态，不在上传卡里展示额外数据识别状态块，模拟对话只在只读示例页展示。
- 上传数据只保存在当前浏览器页面会话中，刷新后清空。
- 用户在聊天输入框中直接用自然语言提问。
- AI 先生成可执行分析计划，前端再基于上传数据做确定性聚合和计算，最后由 AI 解读计算结果。
- 正式助手 API 只支持 `plan` 和 `explain` 分析链路；上传原表不直接发送给 AI 模型，旧的直传底稿分析、AI 取数请求和原始切片分析模式不再保留。
- 当前新增的 Pareto 排名图和小多图趋势只接入财务分析 AI 助手；其它财务模型的接入待定，后续按各模型业务场景单独确认。
- 用户没有明确期间的当前值、是否销售、排名、明细和普通图表问题，会默认使用底稿最新期间；例如“泰国有没有卖 S56EV，单车是多少”不应因未写月份而被拒绝。
- 当 AI 计划缺少可推断的期间或主维度时，系统会先补最新期间和默认业务维度；仍无法执行时，助手以业务口径追问用户补充指标、期间或拆分维度，不向用户暴露内部计划校验错误。
- 用户直接说出底稿里的维度成员时，例如“泰国”“S56EV”或“右舵”，执行前会用完整底稿做唯一匹配并补成筛选条件；如果同一个词可能属于多个维度，则追问用户到底指哪个维度。
- 生成的图表卡片会内嵌在助手回复中。
- 瀑布桥和结构占比图默认不额外塞大表；图形元素的悬浮明细会展示基期 / 本期销量、占比、单车或分子分母等复核字段，用户明确要求全量明细时再使用明细表。
- 单车指标构成、原因或变化来源类问题可以在同一轮回复中组合多张互补图，例如单车指标瀑布桥 + 销量分组柱状图 + 净收入分组柱状图；瀑布桥的中间贡献项应优先下钻到国家、车型等底稿维度成员，而不是停留在抽象原因词。
- 明细表支持类似 Excel 的表头筛选器；文本列可多选值，数字列可叠加大于、小于、介于等条件筛选，并在表格上保留轻量业务类型标识。
- 对话状态会保留近期问题、助手回复、图表历史和分析上下文；其中分析上下文会记录指标、期间、预算 / 实际等口径、对比方式、筛选和焦点成员，用于支持连续追问。
- 重置按钮会清空当前底稿和对话状态。
- 上传成功后第一条回复是数据摘要（文件、表数、行数、期间范围、维度、指标、是否含预算口径）和 3–4 个可直接点击的推荐问题；提问后推荐问题收起。
- 顶部两个按钮含义不同：“新对话”保留当前数据、清空对话；“换数据”清空数据和对话回到上传页。手机端只显示图标。

### 分月指标趋势分析模型

- 源码：`src/app/finance/monthly-trend/MonthlyTrendTool.tsx`、`src/app/finance/monthly-trend/monthly-trend-engine.js`、`src/app/finance/monthly-trend/tool.css`
- 路由：`/finance/monthly-trend`
- 用途：分析连续月份明细数据，观察趋势、环比、同比、同期对比、结构占比和热力图。

已设计图表：

- 多指标月度趋势：折线/散点趋势图。销量按原值展示，其他总额指标可自动折算为单车趋势。
- 同期月度对比：当前年度与上年同月对比折线图。
- 环比 / 同比变化：环比和同比变化率折线图。
- 同比和环比分别核对基期，单独具备去年同月时仍显示同比。整体毛利率按合计毛利除以合计收入计算，百分比指标保持自身单位。
- 结构趋势：维度占比趋势图，展示 Top 分类和可选「其他」项。
- 同比热力图：维度 x 月份的同比变化热力图。
- 环比热力图：维度 x 月份的环比变化热力图。

交互模式：

- 左侧控制台 + 右侧分析画布。
- 上传 CSV/XLS/XLSX 分月明细数据。
- Excel 日期按实际年月读取，金额按单元格原值计算。维度使用显示值，数字格式 `000` 的编码 7 可与文本 `007` 汇总在一起。
- 支持 CSV/XLSX 模板下载；Excel 的数据表第 1 行为共享表头，并带独立 `填表说明`、`字段字典`，连续 18 个月示例来自统一经营故事。
- 选择关注指标。
- 引擎按显式角色、表头和样本类型识别月份、指标与维度，列位置不影响分类；空字段无法判断角色时会在页面内确认后再计算。
- 期间统一规范为 `YYYY-MM`；必填数值支持括号负数、百分号和万/亿倍率，空值或非法值会显示来源位置并阻止计算。
- 根据识别出的维度生成下钻路径和上级筛选控件。
- 支持在控制台重置筛选。
- 从模型列表返回后再次进入时，重建指标和筛选控件，并恢复当前会话的上传数据、关注指标与筛选条件。
- 图表锁定 Plotly 缩放和工具栏，主要通过指标选择和维度筛选完成业务交互。
- 移动端使用折叠式浮层控制台。
- 图表上方有关键指标卡：关注指标最新月份值、环比、同比、年累计及同比，以及单车口径的最新值和环比；数据不足时显示“—”并说明缺什么。
- 多指标趋势各分段纵轴按数值跨度选择小数位，避免刻度重复。

### 多维利润质量诊断模型

- 源码：`src/app/finance/profit-structure/ProfitStructureTool.tsx`、`src/app/finance/profit-structure/profit-structure-engine.js`、`src/app/finance/profit-structure/tool.css`
- 路由：`/finance/profit-structure`
- 状态：测试中
- 用途：上传一张经营明细底表后，按用户选择的质量指标和诊断粒度判断先看哪个维度，并定位拖累整体利润质量的组合。

已设计图表：

- KPI 指标卡。
- 诊断结论卡：展示优先下钻维度、整体单位质量和最大拖累组合。
- 维度解释力图：按单位质量差异和负向拖累判断哪个维度最值得优先下钻。
- 结构质量地图：横轴为销量占比，纵轴为质量指标的单位值相对整体的差异，气泡大小代表销量。
- 拖累贡献清单：按 `销量 x 单位质量差` 排出最拉低整体质量的组合。

交互模式：

- 内测访问码仅签发利润模型权限。签名 Token 在当前页面内存中保留两小时，私人工作台使用单独的访问码。
- 支持上传 CSV/XLS/XLSX 经营明细、加载示例数据、下载 CSV/XLSX 模板；模板族为 `operating-detail`，Excel 的数据表第 1 行为共享表头，并带独立 `填表说明`、`字段字典`。
- 支持选择最多五个诊断维度作为组合粒度。
- 支持选择质量指标、参考指标和期间范围。
- 字段角色不再由销量列位置决定；已知比率按分子/分母重算，期末指标取最新期间值，NPS、满意度等缺少底层计数的指标不生成合计并显示警告。
- 必填期间和数值在计算前校验；括号负数、百分号、万/亿倍率按共享口径解析。
- 支持自动生成维度筛选器并重置筛选。
- 解锁后数据只保存在当前页面会话中。
- 移动端沿用折叠式控制台模式。
- 首次加载默认“大区 + 车型”两个诊断维度（地理 × 产品），避免默认五层切出过碎的组合；用户仍可增加到五层。
- 维度解释力会合并一一对应的等价维度（例如车型 ↔ 品牌 ↔ 业务单元），以“车型（≈品牌、…）”显示一根柱，单色并高亮第一名；“优先下钻维度”卡片说明等价关系。
- 示例数据的指标卡标注万辆 / 亿元 / 万元每辆；上传数据标注“单位同底表”。桌面端拖累清单与结构质量地图等高，较长时在卡片内滚动。

### 利润敏感性分析

- 源码：`src/app/finance/sensitivity-analysis/SensitivityTool.tsx`、`src/app/finance/sensitivity-analysis/sensitivity-engine.js`、`src/app/finance/sensitivity-analysis/tool.css`
- 路由：`/finance/sensitivity-analysis`
- 用途：调整销量、单车收入、成本、固定扣减、税费和利润贡献假设，观察利润敏感程度。

已设计图表：

- KPI 指标卡。
- 波动 10% 对利润的影响：Tornado 风格条形图。
- 目标利润分析：目标利润曲线图。
- 双变量影响矩阵：热力图矩阵。
- 边际瀑布图：从净收入扣减变动成本得到边际。
- 利润瀑布图：从边际扣减固定项和税费，并叠加利润贡献项得到利润总额。

交互模式：

- 支持上传 CSV/XLS/XLSX 假设表、加载示例数据、下载 CSV/XLSX 模板；模板族为 `profit-sensitivity-assumptions`，Excel 同样使用第 1 行表头、自动筛选、`填表说明` 和 `字段字典`。
- 新模板将成本与固定扣减导出为负数。导入时按科目性质归一为扣减额，兼容填写正数的旧模板。
- 选择关注指标和显示单位。
- 输入目标利润。
- 选择双变量分析的横轴变量、纵轴变量和矩阵步数。
- 在生成的百分比控件里调整关键变量。
- 支持重置为默认假设。
- 页面明确展示当前业务口径：所有 Driver 非负、所得税为固定金额，利润总额按“销量 × 单位收入 - 销量 × 单位变动成本 - 固定扣减项 + 利润贡献项”计算。
- 图表锁定 Plotly 缩放和工具栏，用户主要通过假设调整、指标选择和矩阵变量切换完成交互。
- “百分比调整”放在控制台最上方。滑杆范围 ±50%，0% 位于中间，正向绿色、负向橙色从中点填充；更大幅度（−100% 至 +300%）直接在输入框填写。
- 双变量矩阵显示两个轴标题，并用黑框标出当前假设所在格。

## 共享交互约定

- 财务工具应当像实用的 BP / 经营分析工具，而不是装饰性演示页面。
- 标准全屏模型布局是克制的左侧控制台 + 右侧滚动分析画布。
- 移动端控制台默认折叠，必须有清晰的顶部控制按钮，并能通过遮罩或右侧空白区域关闭。
- 除非确实能提升业务工作流，否则 Plotly modebar、滚轮缩放和自由拖拽都应保持隐藏。
- 优先把上传、示例/模板文件、指标选择、期间/月度选择、维度筛选和下钻作为主要交互。
- 用户上传的维度和用户编辑过的业务名称要能进入图表和表格，不要被内部字段名覆盖。
- 手机端工作台顶部有一条渐隐遮罩（`ToolBackButton topScrim`），滚动内容从“控制台 / 返回”按钮下方淡出，不再和图表标题重叠。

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
