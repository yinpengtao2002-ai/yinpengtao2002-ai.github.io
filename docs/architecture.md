# 网站架构说明

这份文档说明网站的分层、各类事实的唯一来源，以及新增模型、工具和接口时要改哪些地方。改结构之前先读这里；结构变了，同步更新这里和 `agent.md`。

## 分层

```text
浏览器
├─ 站点外壳（root layout）
│   ├─ ClientShell：鼠标拖尾、站点导航、站内 AI 助手，是否出现由路由外壳注册表决定
│   └─ PageTransition：路由进入动画，包着各页面
├─ 页面（src/app/**/page.tsx，默认是 Server Component）
│   ├─ 内容页：首页、财务模型库、工具与思考、文章阅读
│   └─ 全屏工具：财务工作台、单词卡、守门游戏、财务 AI 助手
└─ 嵌入式工具：public/ 下的静态应用（单车归因 iframe、/checkmi/、/design/）

服务端（Vercel Functions，Node.js 运行时）
├─ src/app/api/**/route.ts：只做传输——限流、校验、鉴权、组装响应
└─ src/lib/**：业务逻辑——AI provider 层、提示词、安全、财务计算、内容数据
```

没有 Proxy（原 Middleware）。需要鉴权的接口在 Route Handler 内部自己校验。

## 单一事实来源

| 事实 | 唯一来源 | 由它派生 |
| --- | --- | --- |
| 生产域名 | `src/lib/site/config.ts`（`SITE_URL` / `siteUrl()`） | metadataBase、站点地图、文章 OG 地址、单词卡本地开发代理 |
| 路由外壳（导航 / AI 助手 / 装饰效果） | `src/lib/site/route-chrome.ts` | `ClientShell`、`SiteNavigation` |
| 财务模型 | `src/lib/finance/model-registry.json` | 模型库卡片、生成内容、站点地图、AI 系统提示词、聊天里的模型卡片 |
| 托管工具（单词卡、字幕工作台、守门游戏） | `src/lib/data/thinkingLabContent.ts` 的 `hostedToolContent` | 工具与思考列表、站点地图、AI 系统提示词 |
| 文章 | Notion → `scripts/generate-content.js` → `src/lib/data/generated/content.ts` | 文章路由、站点地图、AI 提示词 |
| 联系方式 | `src/lib/config/site.ts` | 首页联系区、AI 系统提示词 |
| AI provider 配置 | `src/lib/ai/providers.ts` | 所有 AI 接口 |
| chat completions 请求格式 | `src/lib/ai/callProvider.ts` 的 `providerRequestInit` | JSON 调用（`callFirstConfiguredProvider`）、流式调用（`openFirstProviderStream`） |
| 私有工具凭证 | `src/lib/security/private-tool-access.ts` | 访问码兑换接口、私有接口的 `hasPrivateToolAccess` |
| 工具与思考的分类筛选 | `src/lib/data/thinkingLabView.ts` 的 `resolveThinkingLabView` | `/thinking-lab` 静态 HTML、客户端筛选、预绘制脚本用的 `data-thinking-category` |
| 站点样式表清单 | `tests/helpers/site-stylesheets.mjs` 的 `SITE_STYLESHEETS` | 样式归属测试、读取 CSS 文本的契约测试 |

新增内容时，优先往这些来源里加一条，而不是在页面或组件里再手写一份列表。

## 新增时改哪里

**财务模型**
1. `src/app/finance/<slug>/page.tsx`（以及工具壳、引擎、样式）。
2. `src/lib/finance/model-registry.json` 加一条：模型库、站点地图、AI 提示词和聊天卡片会自动带上它。
3. 全屏工作台在 `src/lib/site/route-chrome.ts` 的 `finance-workbench` 规则里加上路由。
4. 独立静态页面（`public/` 下的单页，如 `/checkmi/`、`/design/`）不需要第 1、3 步：在 `next.config.ts` 加 rewrite，登记项写 `standalone: true`；不希望被搜索引擎收录的再写 `noindex: true`。
5. 按 `agent.md` 的要求同步 `docs/finance-*.md`。

**托管工具**
1. `src/app/tools/<slug>/page.tsx`。
2. `hostedToolContent` 加一条（会进入工具与思考列表和站点地图）。
3. 全屏或沉浸式工具在 `route-chrome.ts` 里加一条规则。

**私有接口**
1. 在 `PrivateToolScope`（`src/lib/private-tool-access/constants.ts`）里加权限范围。
2. Route Handler 第一步调用 `hasPrivateToolAccess(request.headers, "<scope>")`，失败返回 401 和 `Cache-Control: no-store`。
3. 私有路由不要写进站点地图、导航和 `route-chrome.ts`，这些都会暴露路由。

**AI 接口**
1. provider 配置只从 `getChatProviders()` / `getSpeechProvider()` 取。
2. 一次性 JSON 回答用 `callFirstConfiguredProvider`；流式回答用 `openFirstProviderStream` + `createSiteSseStream`。
3. 路由里先 `await enforceRateLimit`，再校验请求体，最后才调用 provider；在 `vercel.json` 打开 `supportsCancellation`，并把 `req.signal` 传下去。

## 约定

- **能被 `node --test` 直接导入**：`src/lib` 里的业务模块和 API 路由用相对路径加 `.ts` 后缀互相导入，JSON 用 `with { type: "json" }`，类型导入写 `import type`。这样测试可以直接调用真实代码，不必读源码文本。
- **财务引擎接口**：`src/app/finance/<slug>/*-engine.js` 默认导出 `{ initApp, dispose }`，导入时不碰 `window`。React 工具壳先渲染引擎要绑定的 DOM 骨架，再通过 `bootFinanceBrowserEngine({ importEngine })` 启动，卸载时调用 `dispose()`。Plotly 和 SheetJS 仍以全局脚本形式从 `/vendor/` 加载，因为单车归因的静态 iframe 也在用这两个文件。
- **路由外壳规则**按顺序匹配，第一条命中的生效：`prefixes` 是原始路径前缀，所以以某个前缀开头的相邻路由也会命中；`below` 只匹配某个栏目下的子页面，不匹配栏目首页。
- **样式分层**：`src/app/globals.css` 只放设计 token（`:root`、`@theme`）、基础样式和多个路由共用的外壳（导航、聊天面板、财务工具外壳、工具与思考和财务模型库共用的索引页标题等），每个页面都会下载。只属于一个路由的样式放在该路由自己的样式表里，由该路由的 layout 或 page 导入：首页 `src/app/home.css`（`page.tsx`）、404 `src/app/not-found.css`（`not-found.tsx`）、单词卡 `src/app/tools/study-cards/study-cards.css`、文章阅读 `src/app/thinking-lab/[slug]/article.css`、财务 AI 助手 `src/app/finance/finance-ai-assistant/finance-ai.css`（后三个由同目录 `layout.tsx` 导入）、工具与思考列表 `src/app/thinking-lab/thinking-lab.css` 和财务模型库 `src/app/finance/finance-library.css`（这两个由 `page.tsx` 导入：放进 layout 会让文章页和全屏财务工具也下载它们），财务工作台仍是各自的 `tool.css`。
  - 路由样式表在 `globals.css` 之后加载，所以同等优先级时会盖过后面的全局规则。只有不和留在全局的规则冲突的规则才能移出去：`.finance-ai-detail-filter-search`、`.finance-ai-question-input`、`.study-cards-textarea` 设了 `outline`，要靠后面的全局 `:focus-visible` 覆盖；`.finance-index-shell` 和 `.home-shell` 在同一个元素上，手机宽度下要让全局 `.home-shell` 的 `width` 生效。这四条留在 `globals.css`。
  - 每个路由样式表第一行是 `@reference "tailwindcss";`。它不输出任何 CSS，作用是让文件走和 `globals.css` 一样的 Tailwind / Lightning CSS 处理（例如 `color-mix()` 的降级写法）；去掉它，旧版 Safari 会丢掉这些降级。
  - `tests/route-stylesheets.test.mjs` 检查路由样式表的每条规则都以本路由的类名限定范围、由对应路由导入，以及 `globals.css` 里没有只服务一个路由的规则。
- **`/thinking-lab` 是静态页**：页面不读 `searchParams`。`?category=` 由客户端组件 `ThinkingLabIndexFromSearchParams` 用 `useSearchParams` 读取，外面包着 `Suspense`；fallback 是预渲染的完整目录，后面紧跟 `ThinkingLabCategoryPrepaint` 的内联脚本，直接打开带 `?category=` 的链接时在首次绘制前按同样规则筛选，客户端渲染替换 fallback 时页面不跳动。不开 JavaScript 时只能看到完整目录，分类链接不再在服务端筛选。
- **站点 SSE 协议**：`{ text }` 片段、最多一个 `{ error, errorCode, requestId }`，最后恰好一个 `[DONE]`。服务端用 `encodeSiteSseEvent` 编码，客户端用 `createSseDecoder` 解码，两者都在 `src/lib/ai/sse.ts`。

## 测试策略

- **优先写行为测试**：导入真实模块，调用 `getRouteChrome()`、`sitemap()`、`buildSiteAssistantSystemPrompt()`，或者用模拟的 `fetch` 调用 Route Handler 的 `POST`/`GET`。例子见 `tests/site-registry.test.mjs`、`tests/site-assistant-chat.test.mjs`、`tests/private-tool-access.test.mjs`。
- **源码文本测试只用于无法运行的约束**，比如 CSS token、文案、依赖版本。它们锁住的是写法而不是行为，重构时要连同测试一起改，所以不要再为能运行的逻辑新增这类测试。
- `npm run check` 是完整门禁：lint、类型检查、单测和守门游戏测试、依赖审计、守门游戏构建、生产构建、函数包体积检查、Playwright 端到端测试，最后 `git diff --exit-code` 确认构建没有改动已提交的文件。

## 已知技术债与路线图

第一阶段：路由外壳注册表、统一站点地址、注册表驱动聊天卡片、私有接口在 handler 内鉴权并移除 middleware、AI 流式层下沉到 `src/lib/ai/`、财务引擎改为 ESM 默认导出接口。

第二阶段（已完成的部分）：
- 拆分 `src/app/globals.css`：首页、404、单词卡、文章阅读、财务 AI 助手、工具与思考列表和财务模型库的样式移到各自路由（9140 行 → 约 1300 行，构建后每页都要下载的全局样式约 312 KB → 127 KB）。编译后的规则集合与拆分前逐条一致；1440 和 390 两种宽度下逐页对比了截图和所有元素的计算样式。
- `/thinking-lab` 改为静态页面（构建输出 ○），分类筛选在客户端读取。
- 删除从未渲染的 `HomeFinanceSection` 和 `ProductStageVisual`，连同它们独占的样式（`.home-finance-*`、`.product-stage-*`、对应的 `:root` token 和动画）以及 `public/images/product-stage/home-hero-stage.png`。

第二阶段（待做）：
- 内容生成改为输出 JSON，不再用手写的括号解析器回读上一次生成的 TS 文件；slug 覆盖表从脚本里移到数据文件。
- 统一嵌入式工具的接入方式：静态 iframe、Vite 构建产物、外部同步产物和正则打包的 HTML 现在各有一套版本号和缓存处理。

第三阶段：财务引擎逐步改成 TypeScript，并把共享计算从 DOM 绑定代码里拆出来，以便对计算部分单独做单元测试。
