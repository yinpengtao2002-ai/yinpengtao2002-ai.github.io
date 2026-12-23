# Agent Handoff Notes

Future agents should read this file before changing this project. Keep it current when project conventions, finance tools, environment defaults, or deployment behavior change.

## Project Overview

- Site: Lucas Yin's personal website, `yinpengtao.cn`.
- Stack: Next.js 16, TypeScript, App Router, Tailwind CSS v4, Framer Motion.
- Main branch: `main`.
- Expected workflow: make practical fixes, verify locally, then commit and push directly unless the user says otherwise.
- Product taste: warm, restrained, editorial, Claude/Anthropic-inspired. Visual details matter, especially mobile layout, typography, and back navigation.

## Common Commands

- Lint all files: `npm run lint`
- Lint selected files: `npx eslint path/to/file.tsx`
- Type check: `npx tsc --noEmit`
- Production build: `npm run build`
- Regenerate content only: `npm run gen`
- Refresh local browser vendor files: `npm run prepare:vendor`
- Margin model tests: `npm run test:margin`

`npm run build` runs `scripts/generate-content.js` first and may rewrite `src/lib/data/generated/content.ts`. If the generated change is unrelated, restore it before committing:

```bash
git restore --worktree -- src/lib/data/generated/content.ts
```

## Key Structure

Read `docs/architecture.md` first: it maps the layers, the single sources of truth, and what to touch when adding a model, tool, private API or AI route.

- `/checkmi/`: the user-requested standalone BC economics dashboard, served from `public/checkmi/` by a rewrite. Since 2026-12-22 it has its own homepage screen at the user's request; still noindex and out of the sitemap. Keep the separate upstream source and business documentation; follow `docs/checkmi-maintenance.md` and `docs/checkmi-release.json` for validated asset updates. This explicit route-only request overrides the usual finance card/back-button/shell conventions for this tool. Do not change its original BC ledger to the site's FBP assumptions.

- `src/app/page.tsx`: homepage. `src/components/home/HomeStage.tsx` holds the text and links (one section per screen); `src/components/home/stage/` holds the three.js toy-block stage. `poses.js` lists every screen's layout, wall colour, light and camera in the same order as the sections. Computers without graphics acceleration play recordings of the same stage (`film.js`, `public/videos/home/`), and still pictures (`public/images/home/stage/`) cover loading and failures. The recordings and the desktop stills are both 2:1 so one can replace the other without ghosting; while a clip is still downloading, `film.js` shows the still of the same screen, never the previous one. `StageNotice.tsx` tells visitors why they are not seeing live 3D and how to turn graphics acceleration on; after changing the stage, regenerate both with `scripts/capture-home-posters.mjs` and `scripts/capture-home-film.mjs`. `/?stage=3d` and `/?stage=film` force one version. The still pictures are the first 3D frame with identical framing; on phones the framing depends only on the height of the visible screen, and the opening ball hops in CSS (`hero-ball.json`, written by the poster script) until 3D takes over from the same position. `stage/Loader.js` is rendered through `next/dynamic` so the 3D script is preloaded from the HTML. Blocks travel between screens along `routes.json`, planned so that nothing passes through anything else: after changing `poses.js`, `blocks.js` or `motion.js`, run `node scripts/plan-home-stage.mjs` (about 20 seconds) before recapturing; `tests/home-experience-contract.test.mjs` fails on any clipping. `floor.js` draws the floor reflections and the water; each screen's amount is in `FLOORS` in `poses.js`.
- `public/model-nav.js`: the rail on the left of every model page (a button on phones) that switches between models. `scripts/add-model-nav.mjs` adds it to the standalone pages; it runs before every build and in `sync-checkmi.mjs`, so replacing a page as a whole is safe. When a model is added or removed, update the list in it (`tests/model-nav.test.mjs` compares it with the registry).
- `/charts/`: the user's own single-file chart tool, served from `public/charts/index.html` by a rewrite. Replace the file as a whole; do not edit it in place.
- `src/app/layout.tsx`: site metadata and global shell.
- `src/app/finance/page.tsx`: finance model listing page.
- `src/lib/site/route-chrome.ts`: the only place that decides whether a route shows site navigation and decorations such as the mouse trail. `ClientShell` and `SiteNavigation` read it; do not add path lists to components.
- `src/lib/site/config.ts`: canonical origin (`SITE_URL`, `siteUrl()`); never hard-code `https://yinpengtao.cn` elsewhere.
- `src/components/finance/ToolBackButton.tsx`: shared back button for full-screen tools.
- `src/lib/data/generated/content.ts`: generated article/model index. Do not edit by hand.
- `content/`: local Markdown content sources used by `scripts/generate-content.js`.
- `docs/finance-model-inventory.md`: 财务模型清单，记录模型路由、源码、图表和交互模式。每次财务模型内容变化都要同步更新。
- `docs/finance-template-system.md`: 财务模板中枢和模型依赖地图。改上传模板、示例数据、默认数据或模板族映射时，必须先查这里并同步同模板族模型。
- `public/vendor/`: local browser copies of Plotly and SheetJS.

## Finance Models

Finance tools live under `/finance` or as standalone static pages (`/checkmi/`, `/design/`, `/charts/`). A model with its own route should have:

- a route in `src/app/finance/<slug>/page.tsx`;
- accessible no-JS fallback copy through a hidden `ProjectDescription` and `<noscript>`;
- the shared `ToolBackButton`;
- local vendor assets where possible instead of CDN scripts;
- focused tests when calculation logic is complex.

每次财务模型内容变化，都要同步更新 `docs/finance-model-inventory.md`。包括新增、删除、重命名财务模型，新增、删除或调整图表，改变交互模式，改变内测门禁，改变上传/模板行为，或修改模型库元数据。

改经营明细上传模板、示例数据或说明时，先看 `docs/finance-template-system.md`。

Current models:

- `margin-analysis`: `/finance/margin-analysis`
  - Route: `src/app/finance/margin-analysis/page.tsx`
  - Static tool: `public/tools/margin-analysis/index.html`
  - Assets: `public/tools/margin-analysis/engine.js` (calculation), `public/tools/margin-analysis/app.js` (interface), `public/tools/margin-analysis/styles.css`
  - Tests: `tests/margin-analysis-attribution.test.mjs`
  - Purpose: compare two periods of unit margin data and decompose changes into structure/mix effect and rate effect.

- `checkmi`, `budget-dashboard`, `chart-maker`: standalone static pages; see `docs/finance-model-inventory.md`.

- Removed on 2026-12-22 at the user's request: 预算实际对比 (`business-analysis`), 分月趋势 (`monthly-trend`), 利润质量诊断 (`profit-structure`, with its access-code API), 利润敏感性 (`sensitivity-analysis`), 财务分析 AI 助手 (`finance-ai-assistant`) and the goalkeeper lab page. Old URLs redirect (see `next.config.ts`); the last commit that has them is `ea586e2a`. Do not reintroduce them unless asked.
- Perspective BI (`/finance/perspective-bi`) was removed on 2026-10-04 at the user's request, including its `@perspective-dev/*` dependencies; the old URL redirects to `/finance`. Do not reintroduce it unless asked.

## Finance Model Conventions

- Prefer the FBP chain: sales volume -> net revenue -> contribution margin -> fixed deductions -> profit total. Add non-P&L modules only when the model explicitly asks for them.
- Operating-detail workbooks (only `margin-analysis` uses them now) follow `docs/finance-template-system.md`; the shared source is `public/tools/shared/operating-detail-templates.js`.
- Keep dimensions business-readable: region, country, model/product, channel, customer/store where relevant.
- Use upload, template download, demo data, filters, KPI cards, tables, and charts as real controls, not decorative controls.
- Use a left control console plus a scrollable analysis workspace for full-screen tools.
- Use restrained light styling: `#faf9f5` background, white panels, orange/blue/green accents, 8px panel radius.
- Avoid external CDNs for tool runtime dependencies. Use `public/vendor/xlsx/xlsx.full.min.js`.
- If importing old dashboard HTML, remove third-party branding, watermarks, dark neon themes, and purely cosmetic theme controls unless the user explicitly wants them.

## Behavior Rules To Preserve

- Back buttons should use `router.back()` when browser history exists, with a sensible fallback.
- Which global UI a route gets (navigation, decorations) is data in `src/lib/site/route-chrome.ts`. Full-screen finance workbenches and immersive apps hide both; thinking-lab articles hide navigation only.
- The public site is intentionally single-theme light mode. Do not reintroduce a dark-mode toggle or `data-theme="dark"` styling unless the user explicitly asks for it.
- Do not revert user changes or generated work unless the user explicitly asks.
- Keep mobile and desktop in one responsive implementation when feasible.

## AI Configuration

- The site AI assistant (floating button, `ChatWidget`, `/api/chat`) was removed at the user's request; do not bring it back unless asked. `git log -- src/components/ChatWidget.tsx` finds the last version.
- `/api/tools/study-cards` is the only AI feature left and reads `src/lib/ai/providers.ts`. Chat-completions requests are shaped once by `providerRequestInit` in `src/lib/ai/callProvider.ts`; answers use `callFirstConfiguredProvider`.
- The primary provider is GPT (`gpt-5.5`) through `AI_PRIMARY_API_KEY`, `AI_PRIMARY_API_URL`, and optional `AI_PRIMARY_MODEL`; the default URL is `https://api.dstopology.com`, normalized to `/v1/chat/completions`.
- DeepSeek (`deepseek-v4-pro`) stays as the fallback model and requires its own `DEEPSEEK_API_KEY`; it uses `DEEPSEEK_API_URL`, defaulting to `https://api.deepseek.com/chat/completions`.
- Provider order defaults to `primary,deepseek` and can be overridden explicitly with `AI_PROVIDER_ORDER`.
- Production public AI routes use Upstash when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are configured, but fall back to process memory limiting when they are missing or temporarily unavailable. Strict access-code routes can set `requirePersistentBackend: true` and still fail closed.
- Do not hard-code real AI secrets in the repo. Configure production keys in Vercel environment variables.
- Do not reintroduce the old generic fallback variables (`CHAT_API_URL` / `CHAT_API_KEY`); that key path is deprecated.
- On 2026-04-28, `z-ai/glm-5.1` and `z-ai/glm5` timed out through 8848AI, so do not restore them as defaults without retesting.

## Markdown Inventory

- `agent.md`: this handoff file.
- `docs/finance-model-inventory.md`: 当前财务模型清单，包含路由、图表和交互模式。任何财务模型内容变化都要同步更新。
- `docs/finance-template-system.md`: 财务模板中枢、上传模板、示例数据和模型模板族依赖地图。任何模板族或示例数据变化都要同步核对。
- `website-changelog.md`: useful history of the website rebuild. Not used at runtime.
- `docs/architecture.md`: layers, single sources of truth, how to add models/tools/private APIs/AI routes, conventions, test strategy and roadmap. Update it when the structure changes.
- `README.md`: day-to-day commands, content sources, environment variables and deployment notes.

Do not delete stale Markdown files without explicit user confirmation.

## Recent Gotchas

- Run `check:function-bundles` after local/CI builds; `npm run check` includes it. Do not run this guard in `postbuild`: Vercel's build does not produce `.next/next-server.js.nft.json` and validates its own function bundles.
- CSP is attached to the initial document and survives Next client navigation. Keep `wasm-unsafe-eval` in the shared document policy so Goalkeeper (Rapier WASM) also works when entered from the homepage/catalog; do not add JavaScript `unsafe-eval` in production.
- Route entry animations must keep a stable wrapper around Next's children. A pathname-keyed `AnimatePresence` wrapper remounts a new route twice and can clear form input or restart browser engines.
- The margin analysis tool is static frontend files, not Streamlit.
- Desktop source folders may contain extra files such as `.git`, `.DS_Store`, `.claude`, `.devcontainer`, and `agent.md`; do not blindly copy whole folders into this repo.
- Markdown bold rendering has CommonMark delimiter edge cases when `**` touches quote/currency characters. Use `src/lib/markdown/normalizeStrongEmphasis.ts` rather than patching article text by hand.
- Keep finance tools scoped to their own route folders. Shared utilities are fine, but avoid cross-tool globals that can leak between full-screen tool pages.
- There is no `middleware.ts` (deprecated in Next 16) and no private API any more. If one is added, authorize every request inside its Route Handler.
- Modules that tests import must stay loadable by plain `node --test`: relative imports with `.ts` extensions, `import type` for types, and `with { type: "json" }` for JSON. `@/` aliases only work under the bundler.
- Prefer behavior tests (import the module, call the handler with a mocked `fetch`) over regex assertions on source text; see `tests/site-registry.test.mjs` and `tests/ai-provider-call-contract.test.mjs`.
