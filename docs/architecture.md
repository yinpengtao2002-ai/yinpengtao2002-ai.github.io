# 网站架构说明

这份文档说明网站的分层、各类事实的唯一来源，以及新增模型、工具和接口时要改哪些地方。改结构之前先读这里；结构变了，同步更新这里和 `agent.md`。

## 分层

```text
浏览器
├─ 站点外壳（root layout）
│   ├─ ClientShell：鼠标拖尾
│   └─ PageTransition：路由进入动画，包着各页面
│   （哪些路由有这两样，由路由外壳注册表决定；导航由各页面自己画，首页以外共用 SiteBar）
├─ 页面（src/app/**/page.tsx，默认是 Server Component）
│   ├─ 内容页：首页、财务模型、工具与思考（后两页共用 components/sea）、文章阅读
│   └─ 全屏工具：单车归因、守门游戏
└─ 嵌入式工具：public/ 下的静态应用（单车归因 iframe、/design/、/charts/）

src/lib/**：内容数据、站点配置、模型清单
```

没有 Proxy（原 Middleware），也没有 API 接口：最后一个（AI 单词卡）2026-12-27 随工具一起删了。以后再加接口，限流和校验写在 Route Handler 内部。

## 单一事实来源

| 事实 | 唯一来源 | 由它派生 |
| --- | --- | --- |
| 生产域名 | `src/lib/site/config.ts`（`SITE_URL` / `siteUrl()`） | metadataBase、站点地图、文章 OG 地址 |
| 路由外壳（装饰效果 / 进入动画） | `src/lib/site/route-chrome.ts` | `ClientShell`、`PageTransition` |
| 财务模型 | `src/lib/finance/model-registry.json` | 财务模型页、生成内容、站点地图 |
| 托管工具（字幕工作台、守门游戏） | `src/lib/data/thinkingLabContent.ts` 的 `hostedToolContent` | 工具与思考页、站点地图 |
| 文章 | Notion → `scripts/generate-content.js` → `src/lib/data/generated/content.ts` | 文章路由、站点地图 |
| 联系方式 | `src/lib/config/site.ts` | 首页联系区 |

新增内容时，优先往这些来源里加一条，而不是在页面或组件里再手写一份列表。

## 新增时改哪里

**财务模型**
1. `src/app/finance/<slug>/page.tsx`。
2. `src/lib/finance/model-registry.json` 加一条：财务模型页和站点地图会自动带上它。`card` 里写一句说明，标题长的再写个短名字；预览图在 `scripts/capture-previews.mjs` 里加一项。
3. 全屏工作台在 `src/lib/site/route-chrome.ts` 的 `finance-workbench` 规则里加上路由。
4. 独立静态页面（`public/` 下的单页，如 `/design/`、`/charts/`）不需要第 1、3 步：在 `next.config.ts` 加 rewrite，登记项写 `standalone: true`；不希望被搜索引擎收录的再写 `noindex: true`。
5. 按 `agent.md` 的要求同步 `docs/finance-*.md`。

**托管工具**
1. `src/app/tools/<slug>/page.tsx`。
2. `hostedToolContent` 加一条（会进入站点地图），再到 `src/app/thinking-lab/page.tsx` 的“工具”组加一项：名字、一句说明和 1.6:1 的真实截图。
   文章不用改代码：在 Notion 勾选“已发布”，重新部署后自动出现在“文章”组，按日期从新到旧排。
3. 全屏或沉浸式工具在 `route-chrome.ts` 里加一条规则。

## 约定

- **能被 `node --test` 直接导入**：`src/lib` 里的业务模块用相对路径加 `.ts` 后缀互相导入，JSON 用 `with { type: "json" }`，类型导入写 `import type`。这样测试可以直接调用真实代码，不必读源码文本。
- **路由外壳规则**按顺序匹配，第一条命中的生效：`exact` 只匹配一个页面；`prefixes` 是原始路径前缀，所以以某个前缀开头的相邻路由也会命中。

## 测试策略

- **优先写行为测试**：导入真实模块，调用 `getRouteChrome()`、`sitemap()`。例子见 `tests/site-registry.test.mjs`。
- **源码文本测试只用于无法运行的约束**，比如 CSS token、文案、依赖版本。它们锁住的是写法而不是行为，重构时要连同测试一起改，所以不要再为能运行的逻辑新增这类测试。
- `npm run check` 是完整门禁：lint、类型检查、单测和守门游戏测试、依赖审计、守门游戏构建、生产构建、函数包体积检查、Playwright 端到端测试，最后 `git diff --exit-code` 确认构建没有改动已提交的文件。

## 已知技术债与路线图

第一阶段（本次）：路由外壳注册表、统一站点地址、注册表驱动聊天卡片、移除 middleware。

第二阶段：
- 拆分 `src/app/globals.css`（约 400 行）：文章阅读的样式移到自己的路由，让每个页面只下载自己用到的样式。拆分时需要逐页截图对比，因为样式顺序会变。
- 内容生成改为输出 JSON，不再用手写的括号解析器回读上一次生成的 TS 文件；slug 覆盖表从脚本里移到数据文件。
- 统一嵌入式工具的接入方式：静态 iframe、Vite 构建产物、外部同步产物和正则打包的 HTML 现在各有一套版本号和缓存处理。
