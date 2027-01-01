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

- `/checkmi/`: BC 经济性分析 is shown on the homepage and in the model library but not open to the public. The page is one sentence, 暂不公开发布, with no navigation, button or password (user decision, 2027-01-02). The built app, its business notes and the sync scripts were removed from this public repository; the source lives in the user's own local project. Do not bring any of it back unless the user asks.

- `src/app/page.tsx`: homepage. `src/components/home/HomeStage.tsx` holds the text and links (one section per screen); `src/components/home/stage/` holds the three.js toy-block stage. `poses.js` lists every screen's layout, wall colour, light and camera in the same order as the sections. Computers without graphics acceleration play recordings of the same stage (`film.js`, `public/videos/home/`), and still pictures (`public/images/home/stage/`) cover loading and failures. The recordings and the desktop stills are both 2:1 so one can replace the other without ghosting; while a clip is still downloading, `film.js` shows the still of the same screen, never the previous one. `StageNotice.tsx` tells visitors why they are not seeing live 3D and how to turn graphics acceleration on; after changing the stage, regenerate both with `scripts/capture-home-posters.mjs` and `scripts/capture-home-film.mjs`. `/?stage=3d` and `/?stage=film` force one version. The still pictures are the first 3D frame with identical framing; on phones the framing depends only on the height of the visible screen, and the opening ball hops in CSS (`hero-ball.json`, written by the poster script) until 3D takes over from the same position. `stage/Loader.js` is rendered through `next/dynamic` so the 3D script is preloaded from the HTML. Blocks travel between screens along `routes.json`, planned so that nothing passes through anything else: after changing `poses.js`, `blocks.js` or `motion.js`, run `node scripts/plan-home-stage.mjs` (about 20 seconds) before recapturing; `tests/home-experience-contract.test.mjs` fails on any clipping. `floor.js` draws the floor reflections and the water; each screen's amount is in `FLOORS` in `poses.js`.
- `public/model-nav.js`: the rail on the left of every model page (a button on phones) that switches between models. `scripts/add-model-nav.mjs` adds it to the standalone pages; it runs before every build, so replacing a page as a whole is safe. When a model is added or removed, update the list in it (`tests/model-nav.test.mjs` compares it with the registry).
- `/charts/`: the user's own single-file chart tool, served from `public/charts/index.html` by a rewrite. Replace the file as a whole; do not edit it in place.
- `src/app/layout.tsx`: site metadata and global shell.
- `src/app/finance/page.tsx` and `src/app/thinking-lab/page.tsx`: the two index pages. Both are data for `src/components/sea/Sea.tsx`: a sea with one lit thing at a time. The sky follows Beijing time for every visitor (`src/lib/site/skyHours.ts`: dawn from 5, day from 8, dusk from 17, night from 19); all colours, the text included, come from the variables in `Sky.module.css`, so check contrast in all four when changing any. When the names no longer fit, the column slides to keep the lit one in view. Tools and models are screens with a real screenshot; articles are open books showing their first paragraphs, listed under their own heading so nobody takes them for tools. The mouse wheel, arrow keys and swipes go through all of them in a loop (`src/lib/site/wheelSteps.ts` turns one push into one step, trackpad coasting included), but only while the page needs no scrolling. Hovering never changes anything. A name is a real link: the first click switches to it, the next one opens it. Screens wider than 6:5 show names on the left and the lit thing on the right; everything else stacks them. `Sky.tsx` is the sky, sun or moon and sea, shared with the 404 page and `/checkmi/`. The screenshots come from `scripts/capture-previews.mjs`: retake them after changing a tool's interface.
- `src/components/layout/SiteBar.tsx`: the plain navigation of every page except the homepage. It must sit exactly where the homepage's own navigation does (`e2e/sea.spec.ts` compares them).
- `src/lib/site/route-chrome.ts`: the only place that decides which routes get decorations such as the mouse trail and the opening fade. `ClientShell` and `PageTransition` read it; do not add path lists to components.
- `src/lib/site/config.ts`: canonical origin (`SITE_URL`, `siteUrl()`); never hard-code `https://yinpengtao.cn` elsewhere.
- `src/components/finance/ModelNav.tsx`: puts the same rail on models that are Next routes.
- `src/lib/data/generated/content.ts`: generated article/model index. Do not edit by hand.
- `content/`: local Markdown content sources used by `scripts/generate-content.js`.
- `docs/finance-model-inventory.md`: 财务模型清单，记录模型路由、源码、图表和交互模式。每次财务模型内容变化都要同步更新。
- `docs/finance-template-system.md`: 财务模板中枢和模型依赖地图。改上传模板、示例数据、默认数据或模板族映射时，必须先查这里并同步同模板族模型。
- `public/vendor/`: local browser copies of Plotly and SheetJS.

## Finance Models

Finance tools live under `/finance` or as standalone static pages (`/design/`, `/charts/`). A model with its own route should have:

- a route in `src/app/finance/<slug>/page.tsx`;
- accessible no-JS fallback copy through a hidden `ProjectDescription` and `<noscript>`;
- the shared `ModelNav` rail;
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

- `budget-dashboard`, `chart-maker`: standalone static pages; see `docs/finance-model-inventory.md`.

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
- What the shell adds to a route (decorations, opening fade) is data in `src/lib/site/route-chrome.ts`. Navigation is not: each page draws its own.
- The public site is intentionally single-theme light mode. Do not reintroduce a dark-mode toggle or `data-theme="dark"` styling unless the user explicitly asks for it.
- Do not revert user changes or generated work unless the user explicitly asks.
- Keep mobile and desktop in one responsive implementation when feasible.

## AI Configuration

- The site AI assistant (floating button, `ChatWidget`, `/api/chat`) was removed at the user's request; do not bring it back unless asked. `git log -- src/components/ChatWidget.tsx` finds the last version.
- AI 单词卡 (`/tools/study-cards`, its two API routes, `src/lib/ai/` and the rate limiter) was the last AI feature. It was removed on 2026-12-27 at the user's request; the old URL redirects to `/thinking-lab/`. The site now has no API routes and needs no AI keys. `git log -- src/app/tools/study-cards` finds the last version.
- Do not hard-code real secrets in the repo. Configure production keys in Vercel environment variables.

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
