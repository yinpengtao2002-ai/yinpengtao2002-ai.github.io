# Checkmi maintenance

## 海外损益与版本比较上线 · 2026-12-23

同步源项目 2026-12-22 的版本，与公司电脑版同一份代码。源项目当时有未提交的改动，本次发布内容另存为快照 9d26242b947470615315f48c3a9483b9430f3e47，在源仓库打了标签 `website-2026-12-23`，不影响它的分支和工作区。

- 新增海外损益（一张总表生成各国损益表、分组与合计、历史记录）、海外版本比较、NPV；去掉“下载项目 / 打开项目”和基础数据生成损益。其余页签按源项目标注“维护中”。
- 网站以展示为主：飞书取数和导出到飞书依赖只接受本机网页的取数程序，网站上按钮保留但不可用；导入、导出 Excel 可用。不要为此放宽取数程序的来源限制。
- 构建产物里有中文文件名的模块，同步脚本和测试已支持。

下面各节是历史记录，与本节冲突时以本节为准。

## Contribution decimals and current documentation · 2026-10-05

Source be8d3e1c9dc6a9aabcc62a0b96b0a279639793d1 fixes contribution-table per-car amounts at two decimals (16.60 rather than16.6). Shared compact summaries remain unchanged; small amounts still use yuan and tiny nonzero values retain enough precision. No calculation, input, desktop code or installer changes.

The source documentation review corrected fixed-budget editing, direct-entry blanks versus zero, import choices, lifecycle units, optional waterfall reconciliation differences and old-desktop v1 compatibility. A new source docs/README.md separates current guidance from historical material. Public business1.92 adds the display convention with an October5 supplement; it remains identical to the workspace mirror. Historical performance evidence and its unmet total-CPU target are unchanged.

Source number-format checks, TypeScript, focused lint and both production builds pass. A fresh1366 browser verified all15 contribution per-car cells and the small-yuan result, with no page errors; screenshot reviewed. Source docs have243 valid non-archive local links and matching installed Skill files. Website release checks and online verification are recorded after deployment; only validated /checkmi artifacts are synchronized.

Website local validation:16 release/routing checks, production build, TypeScript and32 function-bundle traces pass. ESLint has0 errors and7 existing warnings. The30-file public manifest matches the synchronized build; user-generated posters and other site source are unchanged. Deployment success, live hashes and a fresh1366 contribution-table check remain the final release gates.

## Web responsiveness, lazy views and compact project files · revision92 · 2026-10-04

Source f36a0bd23f8dae28d2802e832ca2de014a010ad7 contains six separate Step0–5 commits. The economics engine and original baseline are unchanged. Fix invalid cash discount input, small per-car amounts/negative zero, consistent source-order variants, disabled controls, demo reserve-account labels and source-gap explanations. Show the waterfall basis beside its title. Numeric fields display grouping without rewriting the focused value or committing on focus/blur; sliders have accessible labels and charts mount after valid dimensions exist.

Saved scenarios and assumption keys are cached; live/baseline results are reused. Memoized presentation receives one deferred snapshot only for parameter updates in the same scope, while project/filter/scenario changes switch the complete presentation immediately. The 750ms entry and new-series-only animation contract remains. Benchmark, accounts/batch, P&L, cash, scenario charts and import are lazy, with retained account drafts and closeable loading shells. Fifty-three unused UI modules and fourteen direct dependencies were removed after reference auditing; parameter demos remain usable.

Web downloads explicitly use v2 project files with full Dataset content deduplication; both versions parse to independent current/original/history snapshots. Legacy metadata, Mapping, saved assumptions and all finite/ID/Mix/vehicle/overflow checks remain. A 50MB expanded-state guard runs before copying references. Default shared serialization stays v1 for unchanged desktop callers; the old installed EXE/DMG and native storage cannot import new web v2 files. No desktop code or packages were updated. Business1.92 is mirrored; current rules and dated decisions were separated with a 61-item comparison awaiting user review.

346 source tests, TypeScript and production build pass; whole-repo lint retains six pre-existing test diagnostics and no new business-source errors. Independent checks compare 392 complete Results, 48 cached views and 28 v1/v2 state roundtrips. Actual1366 production browsers verify numbers/focus/Mix, animation, six lazy entry points, drafts, slow loading, real v2 downloads/reopen and immutable history; no narrow-screen work was performed. The 150-record/10-scenario file shrinks1,813,093→168,337 bytes. Final client entry JS gzip344,932→313,510 bytes and CSS48,854→22,527 (same zlib level6).

Performance remains a qualified improvement: final real-drag total CPU median is58.829→44.551ms for demo and84.124→56.672ms for150 records/10 scenarios; synchronous keyboard-event blocking is7.026/8.758ms. The complete-update target below16ms or halving is **not achieved**. Preserve these honest limits rather than treating deferred work as eliminated. Source evidence is in its docs/verification.md and docs/web-optimization-report.md. Website deployment/contracts and production asset/browser evidence are recorded in the release receipt after validation.

Website validation:16 release/routing contracts, full production build, TypeScript and32 function-bundle traces pass. ESLint reports0 errors and7 existing unrelated warnings. The sync manifest contains30 public files, including all lazy chunks and the unchanged templates; the release contract now searches all validated JS modules for lazily loaded UI text. No other site source or user-generated posters are included. Production status and hash/browser checks follow the push.

## One vehicle family per project · revision91 · 2026-10-04

Source 614f5cd572be9f50ff0d87503abe3552b3da0d90 supersedes row-level vehicle selection: each new baseline belongs to one explicitly selected Modena, Lemans, Kunlun or Ultra project. The dialog asks for that selection before baseline P&L import or Mapping generation; it is committed atomically with data as state.vehicleModel and shown in the header. Basic-plan CSV/JSON/XLSX and the downloaded template need only variant, year, volume and MSRP, plus optional existing fields. Legacy vehicle columns may only confirm the selected family; conflicting or mixed inputs reject the whole batch. Generated display labels contain only variant names, with family retained in raw identity and provenance.

The Mapping library may contain other families, but each generation uses only the selected family and common rules. Per-account four-level inheritance remains. Changing the selection invalidates pending reads and old previews, including clearing the file input to allow choosing the same file again; closing the dialog leaves the current project unchanged. Persistence validates baseline, original and saved-scenario family metadata against an explicit binding. Legacy/unbound packages remain readable without guessing a family. Independent benchmarks do not select or replace project identity. Mapping remains editable only in the project file.

52 focused source tests, TypeScript, focused runtime/core-test lint and production build pass. Five actual browser flows pass: new single-family generation, P&L import/export, independent benchmarks, account workspace and batch calibration. Real project downloads retain family/source; the same vehicle-free plan produces distinct Modena/Lemans results in separate generations. Selection/mode/close async races, P&L interrupted reads and same-file reuse are covered.1366/390/320 Mapping screenshots inspected; no errors or overlap. Other legacy browser tests receive the explicit selection prerequisite and pass syntax checks, but were not all executed. Existing lint diagnoses in two old test scripts are unrelated to their added selection line. Business1.91 mirrored. Fictional fixtures remain local; no EXE/DMG update.

Website validation:16 release/routing contracts, production build, TypeScript and32 function-bundle traces pass. ESLint has0 errors and7 existing unrelated warnings. Stale local development route types for a separately removed page were moved out of the build input before the successful build; no unrelated source was changed. Production verification follows deployment and checks all15 public artifacts plus the complete single-family generation flow.

## Editable project-file Mapping hierarchy · revision90 · 2026-10-04

Source 87d41f74b3d81545bad7804ab3b0287e18151071 supports per-account inheritance from project defaults to vehicle family, vehicle/year, and vehicle/variant/year. Omitted accounts inherit; explicit zero overrides. Rule order is irrelevant. Identical scope/account duplicates, final parent/detail conflicts and rate dependency cycles reject instead of silently picking a value. Empty/null scope fields are omitted; year requires family and variant requires family/year. Current families are Modena, Lemans, Kunlun and Ultra, normalized for new plans and active rules while retaining unknown legacy families and historical snapshots.

The editable interface is state.mapping in the complete .checkmi.json project file, with documented fields and a maintenance CLI that writes readable JSON atomically. There is no web Mapping editor/uploader. The webpage shows read-only rule scopes and effective contributors. Changing configuration leaves saved baseline, original data and scenarios unchanged; uploading a basic plan again previews a new generation. Per-account source rule/scope and effective values survive project save/reopen and manual adjustment.

45 focused source tests, TypeScript, focused lint, production build and the full mapping-generation browser flow pass. Independent review checks all120 permutations of five rules. Browser evidence covers missing-rule gating, atomic failure, async invalidation, family normalization, four-level inheritance, baseline application, real download/reopen and manual-edit provenance. Desktop1366/mobile390/320 screenshots inspected, no page errors/overflow. The P&L and benchmark browser scripts only receive wording updates this round; their full flows were not rerun. Business1.90 mirrored; fictional examples are local only. Web release only, no EXE/DMG or installed desktop changes.

Website validation:16 release/routing contracts, production build, TypeScript and33 function-bundle traces pass. Lint has0 errors and4 existing unrelated Goalkeeper warnings. Production verification follows deployment and checks all15 public artifacts plus the same real Mapping browser flow.

## Project vehicle-year Mapping generation · revision89 · 2026-10-03

Source c45f30926eb86f239807f2c8efdb3e3be21ca385 connects basic-plan XLSX/CSV/JSON to maintenance-prepared Mapping carried in complete project files. One exact vehicle-family/calendar-year rule provides shared unit amounts or rates to its variants; quantity and MSRP remain variant inputs, with an optional explicit BOM override. Ordinary users open the prepared project, inspect coverage/version and upload only their basic plan. Missing projects/rules, incomplete required branches, duplicate rules, parent/detail conflicts and rate cycles cannot apply an invented zero-cost ledger. No actual Xiaomi business assumptions are supplied or published.

Generation reuses the existing ledger and commits to baseline after preview, with the existing replacement warning/reset behavior. Unit/rate inputs remain editable individually or in bulk. Vehicle/variant identity, original rule/version/accounts and BOM source survive project download/reopen and historical snapshots; changing the project configuration does not reprice existing data. Maintenance CLI creates complete files atomically without clobbering prior projects. Mapping custom details are supported; a new-subject browser UI and live database/global rule synchronization remain out of scope.

299 source tests, TypeScript, focused lint and production build pass. Tests include real CLI processes, actual XLSX/CSV/template reads, generated P&L Excel export/reimport, shared variants, missing/zero/conflicts, scenario linkage and immutable provenance. Review fixed uncached Excel formulas silently falling back, duplicate header aliases, custom fixed-detail allocation and unknown unit details becoming zero after unrelated edits. Final new-generation browser flow passes; P&L and benchmark import regressions pass. 1366/390/320 screenshots inspected; no page errors/overflow. Business1.89 mirrored. Only web output is shipped; no EXE/DMG update, public fixture or user data.

Website validation:16 release/routing contracts, production build, TypeScript and33 function-bundle traces pass. Lint has0 errors and4 existing unrelated Goalkeeper warnings. Release contract now checks the usable generation controls and missing-project gating instead of the retired placeholder. The15-file public inventory is verified on production after deployment.


## Compact editing and selectable rate denominators · revision88 · 2026-09-30

Source a0b9e2084339c87d9786090864b8b6bf025edb5e makes account rows compact, with optional formulas, changed-only original values and a sticky save area. Rate controls show their denominator beside the value. Editable cost/expense/deduction accounts, including imported custom details, support unit amounts or rates; quantity, price and computed results retain their foundational roles. Existing allocation and native tax formulas remain available. The system recommends net revenue, MSRP or absolute BOM as applicable; users can change the denominator. Cycles and missing bases are rejected, zero is preserved, and switching bases converts the current amount where possible. Returning to native formulas derives the rate from the current amount rather than restoring the old imported rate; native VAT-rate changes still affect its existing input-tax/surcharge relationship.

The shared ledger projects rate-linked amounts through parents while retaining source residuals. Mixed fixed budgets retain the fixed remainder; rate details follow their bases and volume. A new fixed total conflicts with rate details until those details are converted. Scenario absolute fee replacements still take precedence. Individual/batch editing, explanation, project persistence and live parameter amounts use the same contract. Relative batch changes require matching denominators. Mapping and creating new subjects in the browser remain future work.

All276 source tests, TypeScript, focused source lint and production build pass. Tests include162 amount-preserving account/base conversions, real Excel reread, source residuals, custom details, mixed/zero-volume budgets, cycles, scenarios and project restoration. Account workspace, attribution and batch browser workflows pass;1366/982/390 controls were inspected and an actual mobile overlap was fixed with geometry assertions. Business1.88 mirrored. This is a web-only release; no EXE/DMG or installed desktop update. Website build/routing and live evidence are verified separately below.

Website validation:16 release/routing contracts, production build, TypeScript and33 function-bundle traces pass. Lint has0 errors and4 pre-existing Goalkeeper warnings. The release contains15 validated public files; verify their production hashes and the real account/batch browser flows after deployment.

## Scoped batch calibration and calendar demo · revision87 · 2026-09-30

Source 7e9c030b013a2eb56467f47739d05731a9b3f7c6 adds a collapsible 批量调整 entry in 科目与数据: separate model/year scopes, multiple unit/rate/budget operations, set/add/percentage modes, clipboard rows, protected manual changes, financial/difference preview, one commit and session-scoped undo. A scope budget is allocated once using updated quantities or equal record shares. Parent/detail, duplicate, conflicting custom definitions and rate-driven detail conflicts reject atomically. Pending individual drafts are included explicitly; undo retains work preceding the batch. The user rejected Excel correction roundtrips; existing P&L upload remains available. Mapping generation remains reserved and unavailable.

Explicit variable-selling rates use net revenue in the shared ledger and persist in project files. Source uploads do not silently acquire a rate. Demo years are exactly2027–2031; independent cash-snapshot labels map to the same calendar origin without changing amounts. Original workbook/source and user-uploaded years remain intact.

All266 source tests, TypeScript, focused lint, production build and three browser workflows pass: bulk scope/protection/undo/project reopen, existing account workspace and real full/filtered Excel export. Desktop1366/mobile390 screenshots and control geometry reviewed; checkbox width collision was caught and repaired. Full source lint still reports existing unrelated UI/old-test issues; focused changed-code lint passes. Business1.87 mirrored. Website release checks and live evidence follow below. Web only; do not build EXE/DMG or update the installed desktop application.

Website validation:16 release/routing contracts, production build, TypeScript and33 function-bundle traces pass. Site lint has0 errors and4 existing unrelated Goalkeeper warnings. The15-file release inventory is generated by the existing sync script; production status, byte hashes and the real bulk workflow are checked after pushing.

## Reserved basic-data generation entry · revision86 · 2026-09-30

Source 11474724db17175a709a11d55dc55c62c47e015e replaces the public standard-table choice with 基础数据生成损益, marked 待接入系统规则. The user will provide Mapping later: this release only reserves the entry component, without a basic-plan uploader, rules service, matching or generated P&L. Mapping belongs to the maintenance side, never an ordinary-user upload. The placeholder cannot import or apply an incomplete plan. Switching entry points invalidates in-flight reads and pending previews, without changing applied datasets.

P&L upload/template remain available; legacy XLSX/CSV/JSON parsing and project compatibility remain. Old standard-table download and JSON URL/example controls are retired from the dialog; retain the legacy template artifact for compatibility. Source43 focused import/project checks, TypeScript, lint, build and real-browser P&L/multi-dataset flows pass. Desktop1366/mobile390 final dialog screenshots reviewed. Business documentation1.86 is mirrored. Automatic Mapping calculations and saved rule-version snapshots remain future work. Publish only /checkmi/; no EXE/DMG or installed desktop update.

Local release checks:16/16 route/artifact contracts, site production build, TypeScript and33 function-bundle traces pass. Lint has0 errors and4 existing unrelated Goalkeeper warnings. Deployment and live checks follow the push.

## Compact account numeric inputs · revision85 · 2026-09-29

Source 27b1f35c4783197e3bc0a1eea8d2e4141ccdc5d0 fixes raw floating-point tails in 科目与数据: the demo price now shows190190 and VAT13. Amounts display up to2 decimals, rates4, and budgets in万元6; tiny nonzero values remain visible. Actual typing is untouched, hover exposes the full value, and focus/blur or saving another account never rewrites source precision. Calculation, project files and Excel keep their original precision.

The existing account-workspace browser flow was extended with a failing reproduction, source/typed precision preservation through real project downloads, partial input, explicit zero and tiny nonzero rates. It passes on dev and production builds, at1366/390, without page errors. All257 source tests, TypeScript and focused lint pass; business documentation1.85 is synchronized. Website release/routing checks and deployment evidence are recorded separately. Keep /checkmi/ direct-only.

The user explicitly requests web updates only for now. Do not rebuild EXE/DMG or update the installed desktop app unless requested. Shared source can evolve, but installed desktop versions stay unchanged until a separate desktop release.

Local site validation:16/16 release/routing tests, TypeScript, production build and33 function-bundle traces pass. Lint has0 errors and the same4 existing Goalkeeper warnings. Production artifact hashes and browser behavior are checked after deployment.

## Compact assumptions and unified account inputs · revision83 · 2026-09-29

Source 80ce19a5bb5fd3b1ac7b37bd31972068f91ad000 replaces the large assumptions block with three highlighted text lines and removes investment. Scope/scenario, volume, weighted price/BOM and R&D/selling/fixed manufacturing amounts use the same ledger. Small amounts use 万元/元. 科目与数据 merges the catalog and uploaded-data editor, with separate model/year selection and formula/input/result on each row. Account inputs support appropriate unit amounts, rates, tariff base/rate and model-year total allocation; aggregate results recalculate and link to their constituents. Zero-sales budgets, source residuals, immutable originals and historical scenarios remain intact. Drafts persist between tabs and block project download/open or source replacement until saved/discarded.

All 249 source tests, TypeScript, focused lint and production build pass. Browser validation covers rate/budget/unit modes, invalid rates, actual project downloads and same-ID reopen, zero sales, original restoration, actual Excel roundtrip, saved-scenario recovery, account hovers/drilldown and 1366/390 layouts. Final compact summary and editor screenshots reviewed. Business documentation 1.83 is synchronized. Project JSON retains calculation modes; Excel preserves current values without promising mode recovery. All 16 website release/routing tests, TypeScript, full-site production build and function-bundle checks pass locally; lint has zero errors and four existing Goalkeeper warnings. Live artifact/browser checks gate publication. Keep /checkmi/ direct-only, without homepage/catalog/sitemap entries or Sites synchronization.

## Executive assumptions and uploaded-data repairs · revision82 · 2026-09-29

Source ce145e3cfd65ccf082038f5c39f946a4b9bb6515 adds the highlighted 项目关键假设 before overview results. It presents the displayed scenario's scoped volume, sales-weighted gross price/BOM, R&D amortization, selling/delivery/service expenses and fixed manufacturing costs, plus period/model coverage. Preserve historical baseline snapshots, signed credits and zero-volume fixed budgets. Investment has no explicit source field and is marked 待补充; never infer it from R&D amortization or cash deficits. Demo values are labeled.

This release also publishes previously local uploaded-data editing, separate model/year navigation, immutable original restoration, saved scenario retention beyond four, consistent comparison scope, downloadable/reopenable project files, null-preserving Excel roundtrips, long names and corrected account/input explanations. Project JSON preserves business state; Excel is a report, not a complete project backup. Uploaded work remains local to the browser.

All 240 source tests, types, focused lint and production build pass. Actual browser checks cover summary weighting/scopes/historical inputs, edits, six saved scenarios, project recovery, bad-file protection, original restoration and actual Excel export/reimport. Desktop 1366 and mobile 390 screenshots reviewed; no page errors or overflow. Business documentation 1.82 mirrors the source. All 16 personal release/routing tests, full-site production build, TypeScript and function-bundle checks pass locally. Site lint has zero errors and four existing Goalkeeper warnings. Production artifact/browser checks gate publication. Keep /checkmi/ direct-only, without homepage/catalog/sitemap entries or Sites synchronization.

## Scenario animation and preview navigation · revision77

Source 8d902e1dc88dd308e82a157330c83910c0005d9d restores comparison animation on explicit basis, metric, scope and waterfall endpoint changes. Keep series UUID identity so only a newly added scenario receives new750ms bar/line/point windows; existing schemes and bridges stay displayed. Numeric edits remain immediate, snapshot deduplication/deletion/rollover unchanged. Benchmark/cash navigation is subdued neutral gray and remains usable.

Root cause reproduced with a failing browser assertion (unit switch annual lines remained finished), then passed after explicit chart view keys. Four browser suites pass: scenario-motion, chart-update, scenario-removal and parameter-interaction, including five additions/rollover, exact survivor animation start times, point clipping, signed zero origins, repeated sliders,1366/390 and reduced motion.17 focused finance/identity tests, types, focused lint, build and diff check pass; screenshot inspected. Business1.77/public mirror and Agent/reference docs synchronized. Personal /checkmi/ only, with16 release/routing tests and Vercel/live checks; preserve existing native-build limitation and no home entry/Sites sync.

## Overview simplification and variant terminology · revision76

Source 1a20596bd73a6756ccdfd65d834e77fd739a4fcf moves the MSRP→EBIT waterfall to the end of project overview and labels signed account/net-revenue percentages only after the revenue subtotal (zero revenue:—). Total/unit shares match. Remove only the overview model-dimension gross/EBIT combo pair; annual performance, contribution, variant bars/matrix and benchmark charts remain. Visible labels use 版型, demo names follow, actual uploaded names remain unchanged; old/new standard headers both import. Preserve original complete-template path/sheet/style, while filtered exports use updated visible names.

All220 source tests, TypeScript, focused lint, production build and diff check pass. Eight browser suites cover signed ratios/exclusions, final order,1366/390 label geometry, long names/pagination, repeated drags, scenarios, both imports and filtered/full exports. Finished waterfall screenshots inspected. Business1.76/public mirror and Agent/reference docs updated. Publish personal /checkmi/ only, gated by16 release/routing checks, Vercel production and live artifact/browser checks. Existing local personal-site native-build limitation remains; no homepage entry or Sites sync.


## Equals-sign waterfall legends · revision75

Source 34d0abfde28b4d596c17a27f236ef84b46ac4163 changes only the inline legend separator: name = formula RHS or name = 数据直接接入. No enclosing parentheses. Wrapping, layout, amounts and financial logic are unchanged. Business1.75/public mirror and Agent/reference docs synchronized. Production build, diff check and the existing account-attribution browser suite pass, including exact labels, own-column totals, no below-chart duplicates and long labels without overlap/clipping at1366/390; screenshot inspected. Publish personal /checkmi/ only, with release/routing tests and Vercel/live artifact/browser verification.

## Inline waterfall legend formulas · revision74

Source b91fdc6095eb359a698394df5c24b660df10333a moves formula RHS into parentheses immediately after each right-hand waterfall legend name. Direct input uses 数据直接接入. Own-column totals follow the same placement; no formula blocks or repeated lists remain below the diagrams. Long labels wrap with independent vertical space and connectors, preserving exact segment proportions, signed in-bar amounts and small/zero annotations. Account page/P&L tooltip keep full formulas; calculations/imports/exports are unchanged.

Business1.74/public mirror and Agent/reference docs synchronized. Types, focused lint,18 account/waterfall tests, production build and diff check pass. Browser account-attribution and operating-bridge pass: inline formulas/fallback, own-column hovers, no duplicate blocks, long tax/manufacturing/direct-input text without overlap/clipping at1366/390, signed totals/unit amounts, filters/edits and zero-sales. Popup screenshots inspected. The16 personal release/routing checks gate sync; production Vercel and live asset/browser checks gate publication. Preserve the existing local native-build limitation, personal /checkmi/ only, no homepage entry or Sites sync.

## Formula-only account reference · revision73

Source 70fa4ea0a21847d1354d26f2c9a3de43e4015704 removes account definitions from the catalog, P&L tooltip and waterfall popover. Each shows only a basic formula or exactly 数据直接接入. The two-column heading is 科目 / 计算公式; retained search/classification uses formulas and names. Aggregate sums, taxes, warranty and profit relationships use the signed ledger convention. Own-column totals, ranked component stacks and record clicks remain intact; no financial/import/export calculation changes.

Business 1.73/public mirror and Agent/reference docs synchronized. All 218 source tests, types, focused lint, production build and diff check pass. Production-preview account-attribution checks formula-only content and fallback, all hovers/drilldown, selector replay, benchmark filters/axes and clean 1366/390 layout; screenshots inspected. Publish only personal /checkmi/ with matching asset hashes and live browser checks. The previously recorded local personal-site native-build limitation remains; Linux Vercel production build is the release gate.

## Concise business account glossary · revision72

Source 9cf1ae09550d1cced2ea7bce59d851afec7a1166 replaces the verbose account explanations with one short business definition and optional basic formula per account. The catalog has two columns (科目 / 说明), retaining search and classification. Waterfall and P&L hovers reuse the same concise definitions; dynamic adjustment logic, source metadata, input/dependency labels and downstream prose are removed. Custom parent identities, own-value total hovers, ranked component stacks and source-record clicks remain intact.

Business 1.72/public mirror and Agent/reference docs synchronized. All 218 source tests, TypeScript, focused lint, production build and diff check pass. The production-preview account-attribution browser suite passes at 1366/390, covering concise catalog/search, shared hovers, record drilldown, chart replay and benchmark filters/axes; screenshot reviewed. Financial/import/export behavior is unchanged. Publish only personal /checkmi/ with exact asset/provenance verification. The previously recorded local personal-site native-build limitation remains; Linux Vercel build and live artifact/browser checks gate publication.

## Account attribution, aligned benchmarks and chart replay · revision71

Sourcebbf9c894439bb154e71ef562894b6e9184c27cb7 adds the 科目归因 page with searchable source/formula/parameter/downstream explanations reused by waterfall/P&L hover. Actual P&L delta-anchored taxes and fixed group budgets, standard source formulas, independent custom subjects and reconciliation differences remain distinct. MSRP/net/gross/EBIT total hovers show only their own bar/value/formula; other components retain ranked signed stacks and add formulas. P&L click still opens records.

Visible names are 项目总览 and 项目参数; bottom model annual line removed. Explicit selector/scenario/page/mode changes replay bars, curves, dots and numbers in750ms; numeric edits remain immediate and scale subscriptions isolated. Benchmark global year/model selections affect the whole page. Annual/model sections pair gross and EBIT, sharing category axes across independent datasets with grouped per-unit bars and rate lines, null gaps, weighted values and synchronized responsive pages. No sums across datasets, totals or deltas introduced.

Business1.71/public mirror and Agent/reference docs synchronized.218 source tests, types, focused lint and production build pass. Browser account-attribution, benchmark-upload, overview-performance, model-overview, operating-bridge, parameter-interaction and chart-update pass, covering real multi-format imports, hover explanations/record drilldown, categories/filters/missing gaps, replay and stable drags,1366/390 layouts and clean runtime. Screenshots inspected. Financial engine, Excel templates/exports and cash untouched. Publish personal /checkmi/ only, with exact asset/provenance verification. The16 personal deployment/routing contract tests pass. Local full-site Turbopack is blocked by the machine native-binding policy; its Webpack fallback cannot resolve the pre-existing Perspective alias (configured only for Turbopack). No unrelated application/configuration changes were made; the Linux Vercel production build and post-deploy artifact/browser checks are the release gate.


## Concise saved assumptions · revision70

Sourcefd31447dadbe0279492f14ad86a2eabd8c2fc23e replaces repeated source/scope prose with effective changed global inputs and grouped model/year, fee and Mix settings. Default percentages/tax/fixed-total copy and singleton source metadata are omitted. Keep real scope restrictions, absolute-vs-percentage distinctions, explicit zero overrides, targets and exact Mix/fee values; group only matching full identities, settings and real consecutive years. Baseline has no disclosure. The second summary column is 调整摘要; its220ms height transition is reversible and respects reduced motion. Desktop rows fit content, mobile retains six fields without overflow; redundant bridge note removed. Calculations, snapshot state, deletion, imports and Excel are unchanged.

Business1.70/public mirror and Agent/chart docs synchronized. Source211 tests, TypeScript, changed-file lint and build pass. Browser saved-assumptions checks changed-only copy, collapsed annual groups, unchanged results, real intermediate transition heights, reversal/reduced motion and1366/982/390 screenshots; expanded mobile content is checked against figures for overlap. Scenario-removal regression passes including all selector/P&L/waterfall fallbacks. Publish only personal /checkmi/ and verify exact assets plus live behavior.

## Scenario chip deletion and simpler comparison · revision69

Source74e098d525ccd3090a69fc812495cdd5cb8e1bed moves saved-scenario deletion to independent corner buttons on comparison chips. Removal uses snapshot IDs and synchronizes charts, summary rows, global/P&L options and waterfall endpoints, preserving live assumptions, Mix, filters and remaining snapshots. Selected display/reference safely fall back; removing the matching snapshot reveals current again. Buttons remain visible on narrow screens, support keyboard focus and do not toggle chip visibility. Baseline/current remain nondeletable.

Remove the summary table apply/remove column and both gross/EBIT waterfall numeric disclosures with their exclusive styles. General chart values, saved assumptions, six summary columns and waterfall labels/tooltips/reveal remain. Business1.69/public mirror and Agent/chart notes synchronized. Source204 calculation/import tests, TypeScript, focused changed-file lint and production build pass; dedicated browser verification covers repeated names, hidden/last removal, all selector fallbacks, unchanged results/parameters and1366/982/390 layouts, with screenshots reviewed. Repository-wide lint still reports existing unrelated vendored component and long-model test issues. Publish only personal /checkmi/ and verify exact HTTP hashes.

## P&L upload recognition and zero MSRP · 2026-09-15

Source62066e17a4d89d5be5fc82cba126fa06ccb14625 accepts decorated calendar-year headers including SOP 2028年-现状 and2029年-现状, removes the P&L model-name length limit, and excludes model-year columns whose saved MSRP value is zero. Names do not decide this exclusion; zero-sales models with positive MSRP remain. Carry valid annual headings before filtering so later columns retain their correct year. Missing/invalid MSRP and uncached formulas are not coerced to zero. Existing auxiliary ratio/Average/lifecycle handling, independent subjects and source subtotal preservation remain.

All49 focused import/export tests, TypeScript and source lint pass. The user's unchanged latest workbook imports24 records across2028–2033 and4 models; its120 subtotal discrepancies remain nonblocking and source values are preserved. Source /checkmi/ production build passes. Public business documentation includes the updated filtering and calculation order. Publish only personal /checkmi/ through the existing Git integration, recording exact asset hashes; no uploaded workbook is copied into the release.

## Share progress and percentage centered together · revision67

Source0a9f45aa14127f6bd04dc9ba7835341395f40a2f centers the progress track plus percentage as one flex group with6px gap, on desktop and narrow cards. Replaces revision66 text-only centering; other numeric columns, financial data and denominator rules remain unchanged. Source build and existing cash-snapshot browser verification pass; group midpoint matches cell midpoint within1px at1366/390 and both elements remain visible without overflow. Screenshot inspected. Business1.67/public mirror and Agent notes synchronized; corrected two prior documentation number substitutions without data/code changes. Publish personal /checkmi/ only.

## Centered model values and cash payback cards · revision66

Source b435335a959678a2b294266bd4d1933dbfb8c875 centers contribution numeric/share values and every annual model matrix header/value. Share tracks position independently to preserve the percentage center and existing denominator. Cash snapshot reuses overview card styling for NPV, cumulative cash, maximum funding gap and static payback. Payback uses selected annual snapshot flows, first period t=0, construction included, no discounting, first cumulative recovery interpolated within the year; unrecovered/no-deficit/missing and later renewed deficit states are explicit. Cash remains independent of operating assumptions. Removes obsolete original-template IRR/payback footer constants.

Five payback unit tests, TypeScript, lint and source build pass. Cash browser verification independently reconciles both methods/rate changes, unchanged cash under operating edits and no-cash import, centered text and four/two-column card geometry at1366/390. Existing overview-performance, model-overview and long-model-names pass with shares, saved scopes, Mix, values and drilldown intact. Screenshots reviewed. Business1.66/public mirror and technical/Agent notes synchronized. Publish only personal /checkmi/; no homepage entry or Sites sync.

## Overview annotation polish · revision65

Source c37074774abd8b2061e03fcb0461d38579ecb806 centers contribution subject/unit headers, compacts performance legends by content width, and labels horizontal model bars with actual selected measures. Two-decimal amounts and percent suffixes follow the chosen units; signed/null semantics and subsecond reveal remain. Removes page footer and swap button, labels headline volume as 销量, and assigns a distinct combination-chart benchmark icon. Financial engine, source metadata and Excel contracts unchanged.

TypeScript, lint and source build pass. overview-performance verifies all nine label values against aggregated records and existing scenario/table/benchmark behavior. operating-bridge, long-model-names and continuous parameter-interaction pass. Rendered review checks all eight annotations, two/four-item legends, positive/negative values and1366/390 geometry without overflow. Business1.65/public mirror and Agent notes synchronized. Publish only personal /checkmi/, without homepage entrance or Sites synchronization.

## Centered metric family headings · revision64

Source d6cc3ff8a623773c502244681ba60374b1626791 centers the three existing model metric group headings. No change to the accepted contribution table, controls, financial calculations or Excel contracts. Source build and existing overview-performance checks pass; text geometry verifies centered headings at1366/390 with no horizontal overflow. Business1.64 and Agent notes synchronized. Publish personal /checkmi/ only.

## Metric families and nine-field contribution redesign · revision63

Sourcea9c91e026b8a8880ccca2b139ecd2cfb5511b415 groups all model metric buttons as volume/revenue/unit revenue, gross total/unit/margin, and EBIT total/unit/margin. The contribution table keeps its9 existing fields, now in independent columns under3 group headers with aligned numbers. Narrow layouts show the same fields and units in per-model cards; no horizontal scroll or metadata subtitles. Preserve existing model identity, order, all-model share denominator, default metric, global scopes and data/Excel calculations.

TypeScript, lint,5 model-comparison tests and source build pass. overview-performance verifies field completeness and baseline/adjusted numbers, grouped button order/all9 selections, linked outputs, desktop/mobile alignment and percentage/scenario contracts. model-overview and long-model-names pass, retaining Mix/saved shares, drilldown and full identities. Business1.63/public mirror, focused guides and Agent notes are synchronized. Publish personal /checkmi/ only, with no homepage entrance or Sites sync.

## Aligned contribution and visible metric choices · revision62

Source43641ddd796339d50f5ed76b26f12d8b9d41c40f aligns contribution primary values and the matching rate/unit header rows, removes model metadata subtitles, and exposes all9 lower model metrics as compact horizontal buttons with responsive wrapping. Native fieldset/pressed states, stable grid widths, keyboard focus and bounded color feedback preserve direct interaction. Selection updates bars/matrix/trend together using existing global scope and metric state. Keep KPI → contribution → lifecycle order, full model identities and the all-model share denominator; financial and Excel contracts are unchanged.

TypeScript, lint and source build pass. overview-performance verifies all9 metric values/captions, unique selected state, text alignment, metadata removal and1366/390 layout on the final built preview. model-overview and long-model-names pass with scenario/Mix/share behavior, drilldown, full names and responsive labels. Business1.62 and Agent/focused documentation are synchronized. Publish only personal /checkmi/ with no public navigation entry or Sites sync.

## Contribution below headline cards · revision61

Source06587d6393ed73933fc5873dd2173df3a02ef093 corrects the overview order to four KPI cards → model contribution → lifecycle performance → model performance. This moves existing blocks only; all calculation, scope, share, percentage and interaction contracts are retained. TypeScript, lint, source build and the existing overview-performance browser suite pass on the fixed preview, including exact order and1366/390 bounds. Business1.61/public mirror, focused guides and Agent notes are synchronized. Publish personal /checkmi/ only.

## Unit/rate performance and contribution-first overview · revision60

Source40cafc21e6013c3e1fed62d27352a4d5f741901d places model contribution first in overview, before the four KPI cards. Lifecycle and model gross/EBIT panels pair per-unit profit bars (万元/台) with corresponding margin lines (%). Sum quantities, net revenue and profits before calculating units/rates. Money labels remain below their own bars; rate point labels, axes and model/scenario/benchmark numeric tables include %. Remove the overview break-even widget while keeping financial math and Excel contracts intact. Unit-default waterfall, full model names, global scopes and unchanged model-share denominator remain.

Verification:193 source tests, TypeScript, lint and production build pass. Updated overview-performance verifies exact baseline/adjusted year/model units and rates, table-first order, percentage displays, removed widget and1366/390 bounds. model-overview, operating-bridge and benchmark-upload pass. Long model names and final continuous parameter interaction pass against the fixed production preview, with no runtime errors. Business1.60/public mirror, focused business guides and Agent documentation are synchronized. Personal routing/build verification and immutable asset hashes accompany this release; publish only /checkmi/, with no homepage link or Sites sync.

## Full model names, unit-first waterfall and performance order · revision59

Source f030fc139f5406e1117d52f861204bb49c778dba renders complete model/category labels with measured-width SVG wrapping, word-aware English breaks and Unicode grapheme fallback. Model performance allocates label height without shrinking the plot; horizontal model bars widen the name area and grow row spacing; benchmark charts reduce categories per page on narrow screens. Full model dropdown options wrap, and compact selected fields expose full names on hover. No name, record identity, financial aggregation or shared axis scale is changed.

Overview now presents lifecycle performance, immediately model gross/EBIT performance, then one continuous operating waterfall. The waterfall defaults to unit元/台 and retains its total亿元 switch, shared ledger and zero-volume behavior. The lower metric selector still controls model bars/matrix/annual trend; global filters/scenarios retain their meaning.

Verification:192 source tests, TypeScript, lint and source build pass. Long-model-names checks complete Chinese/English names, no label clipping/overlap,1366/390 bounds, all models reachable by paging, full dropdown text, correct order and unit default against development and the built preview. Existing model-overview, operating-bridge and benchmark-upload suites pass. Final repeated parameter-interaction passes against the fixed production preview; no runtime errors. Personal16 routing/deployment tests and production build pass. Business1.59/public mirror, focused business docs and maintenance instructions match. Publish personal /checkmi/ only, no homepage entrance or Sites sync.


## Global model scope and unit/rate combination charts · revision58

Source e44269d45307bbdde31455ea0da0f9a327d26dac removes the secondary frozen model console. Only metric is local; global filters and display/reference scenarios drive model results. Horizontal model bars and always-visible annual matrix share a desktop row, with annual trend and contribution in separate full-width rows. Volume-share tracks and values align without rebasing selected-model shares. Overview now has one operating waterfall with total/unit switching and unchanged ledger/zero-sales/detail behavior.

Benchmark comparison now displays actual unit net/gross/EBIT and gross/EBIT margins, without total or delta selectors. Gross/EBIT panels, annual view and model views pair monetary bars (万元/台) with smooth percentage lines; both model scales are shared across datasets/pages. Missing values stay missing, independent dataset scope and base-only scenarios remain. Entry uses existing750ms bar/line/dot reveal without replay on edits.

Verification:190 source tests, TypeScript, lint and source build pass. Updated model-overview, model-console, operating-bridge, benchmark-upload and repeated parameter-interaction browser suites pass, including mixed3/4-file uploads, first benchmark against demo, exact unit/rate results, saved Mix/scenarios, global filters, P&L drilldown, aligned shares, zero-volume bridge,1366/390 no-overflow and stable continuous drags. Personal16 deployment/routing tests and production build pass. Business1.58, public mirror, focused business guides, README and Agent notes match. Financial engine and Excel contracts unchanged. Publish only personal /checkmi/ without a homepage entrance or Sites sync.


## Unified model console and explicit benchmark upload · revision57

Source 726b3c0e0d59561a0abeeb1039a30d7894e80e21 replaces the model region's independent selectors with one shared console for metric, model identity, summary year and scenario. Model performance joins this region below project economics. Summary year scopes amount views while the annual line/matrix preserve time context; matrix becomes an expandable audit surface. Annual trend and contribution always occupy separate full-width rows. The console sticks below the measured global deck; model filters preserve the all-model quantity-share denominator and never apply assumptions or alter global scenario selection.

Reproduced and fixed the fresh-session benchmark import bug: 上传对标数据 was forced into first-base replacement, leaving the benchmark page empty. All upload entrances on the benchmark page now explicitly append against the current base, including demo. Ordinary first-base import remains available and preserves previously added benchmarks. Purpose controls are visible before application; importing against demo does not mark it as an uploaded real base.

Business1.57/public mirror, focused business guides, README and Agent instructions match. Verification:192 source tests, TypeScript, changed-file lint and source build pass; model-console, model-overview, benchmark-upload and repeated parameter-interaction browser suites pass, including exact first-benchmark reproduction, shared result/scenario scope, preserved shares, P&L drilldown,1366/390 layouts, pinned console, measured disclosure height/reduced motion and repeated drags without errors. Personal16 deployment/routing tests and production build pass. Financial formulas and Excel templates/export implementations remain unchanged. Publish personal /checkmi/ only without homepage links or Sites synchronization.

## Multi-table benchmarking and consolidated overview · revision56

Source 56dbb2792994d0ba241dbbb141fe9166f1dec5c8 introduces independent named dataset collections: first upload replaces demo/base; subsequent mixed XLSX/CSV/JSON files append benchmarks, while explicit base replacement resets base assumptions/snapshots and preserves benchmarks. Batch failures do not partially apply. The new 对标比较 tab provides shared total/unit/rate observation, selectable reference, separate dataset project/country/gate scopes, common/all/single years, annual lines and shared-scale model panels. Only the base receives a selected current/saved assumption; benchmark records never inherit it.

Navigation now has five tabs: overview, scenarios, benchmarks, cash and P&L. Data/definitions and model-analysis tabs are removed; downloads live in the import dialog. Annual model lines move to the overview bottom left of contribution, stack on narrow screens, and disappear for a single year. Scenario/model measures include unit gross and EBIT rate, with weighted numerators/denominators and percentage-point deltas. Parameter labels say 调整车型 / 调整年度. The business1.56 document, README and Agent notes match; formula/template/export contracts are unchanged.

Verification:189 source tests, TypeScript, changed-file lint, source build and16 personal deployment/routing contracts pass. Browser checks cover real mixed batch uploads through four datasets, renaming/removal, failed/successful base replacement, separate scope/scenario results, weighted units/rates/missing years, preserved benchmark settings across tabs, original model matrix/drilldown and fixed share denominator, both template downloads/styled exports, repeated parameter drags/numeric linkage/Mix locks/zero quantity,1366/390 layouts and real height transitions/reduced motion. Fixes a blank-screen cause where old bar indices referenced a shorter replacement dataset; rectangle color now uses its own payload. Publish personal /checkmi/ only, without a homepage entry or Sites synchronization.

## Remove redundant navigation shortcuts · revision55

Source 646fbda8cc18d773f8b5451ceef2f7b15411b330 removes 查看情景比较, 车型年度走势, 查看计算口径 and the break-even card's 调整经营参数 shortcut, including unused callback props and icons. The six top tabs and top parameter trigger remain the navigation entrances. Keep scenario saving/reset, model filtering, filter reset, matrix P&L drilldown, detail disclosures and the break-even comparison arrow. No financial or Excel changes. Historical local design demos remain unchanged.

Business1.55/public mirrors and README match. TypeScript and changed-file lint pass. Browser verification confirms absent duplicate buttons, all six top tabs and parameter save/reset availability,1366/390 layouts, retained model comparison/drilldown and accurate shares under filters, actual Mix edits and saved scenarios. Personal16 deployment/routing contracts and production build pass. Publish personal /checkmi/ only without a homepage entry or Sites synchronization.

## Aligned values, corrected model panels and stable shares · revision54

Source 5f909ffc9e197573d0947757adec71dbe24e6c05 places lifecycle/model total values below their actual bars, with per-vehicle values beside line points. Direct numbers omit unit suffixes; axes/tooltips retain 亿元 and 万元/台. Native bar geometry keeps values aligned when reference bars appear after an edit. Signed/tiny precision, smooth lines, subsecond entry and narrow pagination remain. Move the horizontal model comparison and numerical matrix together to overview before 车型贡献; keep annual model lines on 车型分析. The matrix retains year selection and P&L drilldown.

车型贡献 volume shares use all models in the same project/country/gate/year and displayed scenario as the denominator. Viewing only C preserves23.7%, while actual Mix changes and scenario selection still update the share. Headline metrics and P&L continue using the selected model scope. Business1.54/public mirrors match; Excel and the financial engine are unchanged.

Verification:183 source tests, TypeScript, changed-file lint and four browser suites pass. Checks cover actual bar/value alignment after reference-series insertion, positive/negative1366/390 layouts, chart placement, weighted single/all-year results, matrix drilldown, C23.7% under model selection and annual filters, actual Mix change to30%, and saved/baseline scenario switching. Continuous editing, reduced motion and total/unit waterfall regressions pass. Personal16 deployment/routing contracts and production build pass. Publish personal /checkmi/ only, with no homepage entry or Sites synchronization.

## Direct chart values and overview model comparisons · revision53

Source b0520c02173e4d9da287d2408fc0343e2eed5516 restores smooth connected model unit lines. Lifecycle/model total bars and unit points now carry direct values, including both compared scenarios. Totals remain 亿元; both charts' unit axes, labels and tooltips use 万元/台 without changing ledger amounts. Tiny signed amounts retain necessary precision. A bounded label layout separates annotations without moving marks; Recharts' label layer keeps them above bars, and the same subsecond reveal keeps labels/lines synchronized. Narrow screens paginate both dimensions with stable full-range scales. Hidden chart tooltips reset stale transforms to prevent overflow after resizing.

The annual model lines and 年度车型对比 horizontal bars move together to overview before 车型贡献. Bars default to 全部年度 and also accept a single year within the global filter. All-year totals/volumes are summed before deriving weighted unit EBIT and gross margin; missing and zero remain distinct. Model Analysis retains its numerical matrix and P&L drilldown. Business1.53/public mirrors match. Excel templates, exports and economics are unchanged.

Verification:183 source tests, TypeScript and changed-file lint pass. Browser checks verify actual single/all-year results, weighted ratios, current/reference linkage, relocated order, retained matrix drilldown, direct value/unit accuracy, connected lines, positive/negative1366/390 label separation and no horizontal page overflow. Overview total/unit waterfall and repeated parameter/negative-EBIT/reduced-motion regressions pass. Personal16 routing/deployment contracts and37-page build pass. Publish only personal /checkmi/ without a homepage entry or Sites synchronization.

## Overview rates, model performance and amount-basis badges · revision52

Source 19e88bfe998f5e883d0a4dd428ed6a4c293defc0 makes gross/EBIT rates the primary overview profit values, with their total amounts below and percentage-point comparisons. Both continuous operating bridges have prominent, distinct 总额 · 亿元 / 单车 · 元/台 badges. Add model performance below lifecycle performance: aggregate selected years by full model identity, compare gross and EBIT total bars with quantity-weighted unit dots, and keep nominal categories unconnected. Shared filters and scenario choices, equal-value de-duplication, missing/zero cases and signed fixed losses remain consistent with the ledger. Responsive model pagination uses the same axes across pages and never changes filters. Annual charts retain their prior rules.

Verification:180 source tests, TypeScript and changed-file lint pass. Browser checks independently verify rate/amount card values, percentage-point differences, badges, model total/unit tooltips, yearly/model filters, live scenario changes, zero-revenue rates, identity handling,1366/390 layouts and stable pagination scales. Continuous total/unit waterfall and repeated signed-parameter chart-update/reduced-motion regressions pass. Both business1.52 document copies match. Personal16 deployment/routing contracts and37-page production build pass. No workbook/import/export or cash-flow logic changed. Publish only personal /checkmi/ without a homepage entry or Sites synchronization.

## Continuous operating waterfalls in total and per-vehicle views · revision51

Source 343fb87889ebb287c79f4d7c9ff00a12b47aea1c joins the overview's former income/gross and gross/EBIT bridges into one full-width MSRP→net revenue→gross→EBIT chart. The matching chart directly below divides every amount, cumulative coordinate and child breakdown by the same selected scenario quantity. Total labels use 亿元; per-vehicle labels use integer 元/台 (two decimals below1 yuan) and two-decimal details, without rounding the ledger. Zero-quantity per-vehicle values are unavailable while total fixed costs/losses remain. Four cumulative anchors start at zero and have no constituent popover; signed account movements, genuine residuals, original colors and subsecond progressive entry remain. Desktop columns are tighter and narrow charts rotate to fit without horizontal dragging.

Remove only the overview's final net-profit metric card, leaving four cards, the break-even component, net-profit/income-tax calculations and other net-profit uses intact. The two Excel templates, r50 footer/freeze and all import/export rules are unchanged. Business1.51 mirrors match. Verification:177 source tests, TypeScript and changed-file lint pass; browser checks independently reconcile total/per-vehicle amounts, hover units, current scenario amounts, price edits, year/model filters, zero quantities, four cards, preserved break-even,1366/390 layout and entrance motion. Existing continuous chart-update, negative-EBIT and reduced-motion regressions pass. Personal16 deployment/routing contracts and37-page build pass. Publish only personal /checkmi/ with no homepage entry or Sites synchronization.

## Restored parameter footer and frozen column headers · revision50

Source dcf565c0053e4477b20da10aeb076e1a40866a35 restores the established calculation-parameter and filling-instruction styling in template rows70:89. Main rows1:69 retain the exact original BC formatting. The workbook keeps the original style registries and indices, appending only the footer styles and dependencies; do not replace the complete style table and lose this exception again. Parameter input colors, two-decimal percentages, note wrapping, row heights and merges are restored without changing any values, formulas or economics. Both the blank download and complete scenario export now freeze the first five header rows and first two columns at C6, retaining70% zoom. The current-filtered report is unchanged.

Verification:172 source tests, TypeScript and changed-test lint pass. The independent source contract retains7659 main/header cell style indices and row attributes, original style-registry prefixes, theme, widths and header content;2220 footer cells, row attributes and merges match the r48 footer. All9879 workbook values/formulas and all merges remain unchanged from r49. Reopened calculation probes and template/complete-export visual checks pass. Full-export tests cover actual parameter values, dynamically shifted footer rows, note merges and C6 views. Browser checks pass for complete saved/baseline/difference exports and formula/pasted-value imports. Business1.50 mirrors match; personal16 routing/deployment contracts and37-page production build pass. Only the personal /checkmi/ route is published, with no homepage entry or Sites synchronization.

## Exact BC source formatting and BOM child label · revision49

Source 38906cd3595adf8b02dfec054189bdf77a3232cc supersedes r48's partial style alignment. The upload template now carries the original BC worksheet's full style table/theme and mapped cell, row, column and view metadata: fonts, grey italics, original exceptional colors, borders, alignments/leading indentation, number formats, heights, outline/hidden states, C1 freeze and70% zoom. Remove the invented B2:B5 identification block and restore the original B1 title. Keep established business rows, including the reserved cost input at its source2pt height, and preserve original inputs/core formulas. Base BOM is now - BOM成本; old unprefixed templates remain accepted.

Average/lifecycle use quantity totals and quantity-weighted unit amounts. Ratios follow the original scope and signs: blank through revenue deductions, signed profit/net revenue, and negative signed cost/net revenue. Auxiliary cells are ignored by the importer. The complete exporter reuses the template style table and every mapped style/group attribute instead of recreating an appearance; dynamic rows retain template hierarchy. The existing current-filter report keeps its independent report format. Upload identification uses existing business/header anchors; original BC recognition, economic calculations, zero-volume handling and numeric override rules remain intact.

Verification:169 source tests, TypeScript and changed-file lint pass. An independent contract extracted from the original workbook checks7659 raw cell styles, all mapped row/column/view metadata,555 header values, merges and exact styles/theme hashes. Reopened effective styles and1800 prior inputs/formulas also match; temporary BOM changes reconcile through annual and lifecycle EBIT. Rendered template and complete export were inspected. Browser checks pass for formula and pasted-value imports, added years/subjects, actual BOM dash, complete saved/baseline/difference exports and1366/390px layout. Business1.49 mirrors match. Personal16 routing/deployment checks and37-page production build pass. Publish only the personal /checkmi/ route; no Sites or homepage entry.

## BC column layout and two P&L exports · revision48

Source 1b7283599e0c171a780c222e7d23b0e40c7fa725 aligns the downloadable P&L template with the original BC测算模板 through A:DG:111 column widths, grouped headers, model/Average, income-ratio and lifecycle columns, spacer columns, original Normal font 等线12 and theme. All r47 subjects and formulas remain in order; data moves down one row, labels to B, freeze C6. Only actual annual model amount columns are imported. Auxiliary columns never affect validation or calculations; dynamic groups and legacy templates remain supported.

The original export is now 导出当前筛选损益表 and retains its filtered report format. Adjacent 导出完整损益表 fills the upload-template layout from the chosen scenario's entire dataset, ignoring top filters and exporting actual values even from a difference view. It preserves actual custom subjects, separate outside-BOM gifts, pasted totals, source precision and tariffs. Zero-volume records without budgets retain scenario unit inputs; incompatible remaining budgets, input signs, prices, quantities and excessive column counts produce explicit errors before a misleading file is generated. Dedicated project/country/gate metadata and original income-tax grouping are not representable in this template; the documented roundtrip guarantee covers operating amounts through EBIT.

Validation:163 source tests, TypeScript and changed-file lint pass. Browser checks cover both import modes, extra years/models/subjects, auxiliary junk, repeated edits and1366/390px layout. Complete-export browser checks verify saved scenario versus later edits, full25 model-years despite one-model/year filtering, baseline and difference modes, exact re-imported economics and template styling. Read-only workbook checks verify111 widths and headers plus1800 mapped original input/formula cells; reopened calculations and rendered exports pass. Business1.48 mirrors match. Personal16 routing/deployment tests and37-page production build pass. Ten-file release includes both template files and all shared/lazy Excel chunks. Publish only direct personal /checkmi/; no homepage entry or Sites update.

## Explicit BOM base and subtotal · revision47

Source 4a6c77801ebc8a0f0372c8140e469fd2347a0854 supersedes r46's inclusive-input convention: physical17 BOM成本总额 now sums18 base BOM成本,19 gift and20 tooling. Overall cost counts the subtotal once. The upload adapter detects the explicit parent label; canonical20 is the parent,1000 is the known driver-linked base child. Legacy r45/r46 definitions and amounts remain compatible. Numeric subtotal overrides and independent additional subjects retain their existing rules.

P&L/Excel place the base directly below its parent, before gift/tooling. The operating waterfall shows the same three constituents and omits the separate gift bar when its source row is absent. Source/demo/standard-format economics and cash are unchanged. Business1.47/public mirror match; the styled template retains B5 freeze and five year/model header groups.

Validation:142 source tests, TypeScript, changed-file lint, and formula/values-only browser imports pass. Browser verifies four-row UI/Excel hierarchy and exact sum with two-decimal formatting. Reopened workbook input changes verify100000+2000+3000=105000, gift+2000 lowers unit EBIT95000→93000, then base+10000 lowers it to83000. Read-only comparison confirms2,094 preserved cells with shifted formulas/styles/heights/merges and zero cached errors. Personal16 deployment/routing tests and37-page build pass. Publish only the direct personal /checkmi/ route.

## Simplified BOM inputs in the P&L download · revision46

Source e6f95a3124f3843cfd3cc9aab655217ca076e171 removes the template's BOM unallocated input and separate duplicate gift row. BOM is now a yellow complete signed unit-cost input; the single retained gift and tooling rows are included breakdowns. Cost/gross/EBIT count the BOM parent once. Later Excel references, source formats, row heights and note merges move two rows; B5 freeze and all five year/model groups remain. Original attachment, standard template, demo/source economics and compatibility with old template IDs1000/23 remain unchanged.

Verification:139 source tests, TypeScript and changed-test lint pass. Reopened XLSX calculation changes BOM−100000→−110000 and EBIT100000→90000 yuan/vehicle with no duplicate detail charge. Read-only comparison verifies2,095 retained cells, shifted formulas/styles/heights/merges and no cached errors. Browser formula and values-only uploads, custom rows/years/models, exact formatted Excel values, parameter edits and compact layout pass. Business1.46 mirrors match. Personal16 deployment/routing tests and37-page build pass. Only personal direct /checkmi/ is published.

## Pasted numbers and nonblocking reconciliation · revision45

Source bf9701f150019d3bfbf7082e1bc3f40fc5104cdb fixes a reproduced tax-total false rejection: r44 recalculated numeric tax details from parameter rates before comparing the user's pasted subtotal. Explicit finite source values, including0, now take priority for tax/VAT/warranty, subtotals and core profit metrics. Formula/blank totals retain known aggregation. Real differences are preserved as visible residuals with bounded notices rather than rejecting the file; cent rounding does not trigger mismatch notices.

Scenario changes anchor on the uploaded baseline and apply supported tax/price deltas. Manual manufacturing/selling and net/gross/EBIT differences survive quantity changes and reconcile in the ledger, P&L export, operating waterfalls and scenario bridges. Cash, standard rows, original BC compatibility, independent custom entries, fixed budgets and group inclusion once remain. Business1.45/public mirror match; templates are unchanged.

Verification:138 source tests, TypeScript and changed-file lint pass. Browser tests pass for values-only XLSX with exact exported VAT−18000/tax−600/gross69000/EBIT62000 yuan per vehicle and visible residuals, original formula fixture, downloads, added years/models, continuous absolute/percentage edits, responsive layout and native chart entrance/no-replay. Publish only personal direct /checkmi/.

Personal16 routing/deployment contracts, TypeScript and37-page production build pass. Eight-file release retains unchanged styles and both templates; only the entry/lazy-export build references and business guide change.


## Two upload templates and extensible P&L · revision44

Adds distinct P&L/standard-row upload choices with two downloadable Excel templates. The supplied P&L layout supports dynamic SOP years/model columns and inserted/deleted detail rows within known parents. Predefined sums/taxes are recalculated from input leaves; uploaded custom formulas are never executed. New subjects retain independent amounts and flow into parent totals, named hover details, scenarios and the formatted P&L export. Imported group allocation enters EBIT once; fixed expenses retain source budgets. Original BC compatibility and cash isolation remain.

Source verification:134 economics/import/export/scenario tests, TypeScript and changed-file lint; browser coverage for actual XML row/year/model edits, upload previews/errors, both downloads, reopened Excel amounts/formats, repeated absolute/percentage edits and1366/390px layout. Animation regression now compares edits against the completed entry's initialized startTime rather than a pending animation's null startTime. No chart runtime changes. Business1.44 mirrors match. The release allowlist now includes both templates and hashes eight files. Personal direct /checkmi/ only; no Sites, demos or homepage link.

Source cac1d7b8cc0f00591ec63e95ff00babbe53960ff. Personal checks:16 deployment/routing contracts pass, lint has no errors and the four existing Goalkeeper warnings, TypeScript and the37-page production build pass.


## Live amount values in price and cost · revision43

Source6e5593ee72a08a6123ac666fc55f42c45b40228a fixes the common-only amount preview: heterogeneous model/year amounts previously stayed 多值 during percentage edits. 实时金额 now displays the current-quantity-weighted unit value, including exact Mix allocations, with a small 加权 qualifier. Zero quantities use original-volume/equal reference weights; no records stay unavailable. Original-volume percentage comparison and direct monetary target/local precedence remain unchanged. Merely displaying the average never changes any underlying unit amounts.

All124 source economics/import/export/scenario tests, TypeScript, changed-file basic lint and production build pass. Expanded browser regression covers initial numeric values for all three fields, percentage edits and held-pointer live updates, Mix100% concentration, reset, target/local/save/P&L and1366/390px layout. In-app layout inspected. Business1.43 and its source mirror match. Existing quantity/Mix controls, ledger, snapshots, source workbook, cash and special totals unchanged; personal direct /checkmi/ only.

Personal validation:16 deployment/routing contracts pass, lint has no errors and the four existing Goalkeeper warnings,37-page production build and TypeScript pass. The seven-file release manifest retains the unchanged template and stylesheet.

## Absolute and percentage parameter inputs · revision42

Source81b5e91bfdab05331ea9b4f6200026d684af9343 adds final price/BOM/deduction amounts in yuan per vehicle beside percentage sliders/inputs. Amount edits display change against the immutable original; percentage edits replace the target using that same baseline. Local inputs of either mode override global defaults. Multi-record percentage summaries use original volume weights, independent of Mix; zero baseline ratios remain undefined. Known subaccounts preserve original proportions and missing-detail reconciliation.

Total vehicles and original-relative percentage are editable beside the allocation-year selector. Model quantities accept exact integers, rebalance unlocked peers, retain locked counts and feed the same annual allocation, P&L and saved-scenario ledger. Displayed two-decimal Mix never rounds an exact vehicle input. Total changes preserve actual allocation proportions including zero/restore. Numeric targets and integer allocations are included in styled Excel assumptions with correct units/formats.

All122 upstream economics/import/export/scenario tests, TypeScript, changed-file basic lint and production build pass. New browser regression verifies bidirectional price and total inputs, scope, continuous dragging beyond prior slider limits, exact counts, locks, saves/P&L and1366/390px overflow. Existing repeated-parameter and native chart-motion regressions pass. In-app desktop/narrow layouts inspected; temporary viewport reset. Business doc1.42 matches source mirror. Original workbook, cash and special fee-total rules unchanged; retain revision41 crash fix. Personal direct /checkmi/ only.

Personal verification:16 deployment/routing contracts pass, ESLint has no errors and the four existing Goalkeeper warnings,37-page Vercel production build and TypeScript pass. Seven manifest files include the new entry/CSS/lazy Excel chunk, matching business guide and unchanged template.

## Repeated parameter edit crash · revision41

Resolves the revision40 open investigation below. The user's actual production Chrome captured React185 (maximum update depth) in Recharts Bar animation-end state updates, invoked by JavascriptAnimate cleanup. Price/cost and Mix both continuously update these charts. All four production Bar declarations now use native SVG entrance clips with Recharts JS animation disabled, eliminating that cleanup/state feedback path. Keep numeric-zero origins in both orientations, signed amounts, custom model colors,750ms entry and reduced motion. In-place edits render final values and retain completed clips. Existing line/marker, waterfall and business rules remain unchanged.

Source53fee82582f6b9698ac035ae48b90c06445e5b29:112 source regressions, TypeScript, basic changed-file lint and build passed. Browser regression first failed on continued geometry interpolation before the fix and now passes; it also checks entry duration, negative EBIT, zero origin, no replay during edits and reduced motion. Repeated parameter drags/numeric/save/navigation pass at1366x768 and2560x1264. Exact fatal stack was captured in the user's session; the headless test reproduces the unsafe animation behavior, not a deterministic fatal race. Business guide1.41 matches its source mirror. Only personal direct /checkmi/, no homepage entry, demos or Sites.

## First Mix drag and total-row composition · revision40

Capture resolved editor selection on first Mix write to prevent all-years scope becoming the new plan year list and remounting the active slider. A failing browser test reached24.39% instead of60% before the fix; it passes afterward and preserves the actual slider DOM. Composition returns to the right of total sales, uses the same plan shares/colors, and wraps on narrow screens. Reserve restore-action space to avoid first-edit layout jumps. No economics changes.

112 source tests, TypeScript, basic changed-file lint and the continuous-drag/numeric/save/navigation browser regression passed.1280x640 editor187.93px and no page overflow;390px page375/375 and editor326/326. Business guide1.40 mirrored.

OPEN: user-reported white-screen crash after2–3 edits has not been reproduced or resolved. No captured error in their existing older tabs; fresh local/production and in-app repeated-edit probes produced no uncaught errors. Await exact reproducing steps; do not advertise this release as a white-screen fix. Upstream docs/parameter-workbench.md contains investigation evidence. Personal direct /checkmi/ only, no homepage entry, demos or Sites.

## Compact notebook parameters · revision39

User requests a much smaller editor on14-inch notebooks, and reiterates no total/unit fee selectors. Monetary totals and tax remain; presentation now uses a single horizontal category/save/reset/compare toolbar, four expense fields, and five Mix model inputs per desktop row. Remove duplicated titles, descriptions, composition strip and disabled tariff input; tariff is a short inactive label. Narrow inputs remain readable with two columns. Single Mix plan no longer duplicates a tab; multi-plan/conflict selection remains. Historical local demos use compact=false.

1366×768 special panel falls417.59→182.64px; price/Mix about188px.1280×640 fits the common controls without internal overflow;390px page/editor have no horizontal overflow. Cap280px and48dvh minus the measured toolbar, with120px floor, keeps long/error states internally scrollable. Height motion remains0.26s; after a1945px P&L scroll the deck spans0–294.30px and two frozen table headers begin295/345px. Quantity/Mix edits, scoped monetary input and blank-name saved alias were exercised. Source112 tests, TypeScript, basic changed-file lint and build pass; document1.39 is mirrored. No model, source, P&L/export numbers or cash changes. Publish only direct /checkmi/, no home entry, demos or Sites.


## Editable expense totals · revision38

User clarified special adjustments require actual monetary amounts. Production now has four direct total inputs in 万元: manufacturing/R&D/fixed selling/group allocation. No total/unit selector or group-rate input; price/cost keeps price/BOM/deductions. Monetary scope follows top filters, shown explicitly. Capture original fee proportions by record ID once; viewing subsets or subsequent quantity/Mix changes never repartition the total. Partial edits preserve other scopes, zero is explicit, restore removes only selected amounts. Fixed totals and child ledger feed gross/EBIT, annual tax and break-even; group is charged once. Unchanged source group-ratio behavior remains only until an explicit amount is entered.

Preserve B layout and0.26s actual-height motion. Saved amount maps are deep-copied and participate in duplicate-current matching. Excel keeps the signed main ledger and adds numeric expense assumptions with scope/unit notes. Business guide1.38 is synchronized. Upstream112 tests, TypeScript, basic changed-file lint and production build pass. Browser confirms totals unchanged after1.2m volume/modelA40%Mix, saved name alias, filtered annual allocation and390px no page/editor overflow. Only personal /checkmi/, no homepage entry/demos/Sites.


## Special allocations and four-metric comparison · revision 37

User requested price/cost before Mix, and evaluated additional special adjustments. Default group is now price/cost. R&D allocation and fixed selling can independently inherit or override the common total/unit convention; net-revenue group allocation can use an explicit rate or retain individual source rates. Group allocation always enters EBIT once. Defaults, immutable source rows, existing scoped percentages, scenario matching and independent cash snapshot remain. Mixed-mode break-even includes only effective fixed totals. P&L child rows and Excel assumptions use the same modes and numeric group rate; business guide1.37 explains sequence, scope and examples.

Scenario comparison keeps quantity, net revenue, gross and EBIT only. Four small charts group the same account together; quantity uses 万台, money uses 亿元, with independent axes. Net revenue is visually lighter. Annual lines switch EBIT/gross, and values/saved tables contain the same four metrics. Waterfalls remain below. Hidden tooltip positioning is bounded on narrow resize. Source108 regressions, TypeScript and real desktop/mobile interactions passed; upstream lint limitation remains documented. Keep personal direct-only publication, no demo entry or Sites synchronization.

Personal validation: all16 release/routing/deployment contracts passed and the37-page production build completed, including TypeScript. The seven manifest files contain the matching business document and the lazy Excel export chunk.

## B parameter workbench and saved-scenario display · revision 36

User selected B from three LOCAL design demos. Adopt its sage/neutral grouped parameter workspace in the formal dashboard: Mix, price/cost and special categories; single scenario name/save form at the editor top. Comparison's extra form is removed. Categories switch by260ms measured height, preserve values and remain inside the frozen deck; mobile Mix has two columns. Only the formal built entry is synchronized here; A/B/C demo sources and review entry remain local.

Saved-current deduplication uses full parameter/Mix state rather than formatted profit equality. Whole-page current aliases the latest matching saved name; price/cost/Mix/tax edits restore a current draft. The comparison chart omits current only when assumptions and record scope both match a saved snapshot, including its legend/value/waterfall options. A different year/model scope remains comparable. Saved deletion, record-order allocation ties, tax, locks and no-data rules are retained. Business document1.36 covers the sequence; no financial engine/source/cash/export format or homepage/Sites changes.

Revision36 verification: upstream102 regressions, TypeScript and formal build passed; real browser checks covered saved/current transitions, automatic naming, Mix total, tax, different-year scope, P&L names and desktop/390px layouts. Upstream basic lint passed with native type-aware helper unavailable on Windows (see source QA receipt). Personal16 route/release/deployment checks and37-page production build passed; ESLint has no errors and the four existing Goalkeeper warnings. The deployment test now uses `fileURLToPath` so Windows paths do not duplicate the drive letter. Slider center alignment avoids hidden-panel measurement dependence without resetting drafts. Publish only the seven manifest files and this maintenance record.

The user requested the existing BC dashboard at `https://yinpengtao.cn/checkmi/` with no homepage, navigation, finance listing, sitemap or assistant recommendation entry. It is a directly accessible page; this is not an access-code gate. Route-specific `X-Robots-Tag` asks crawlers not to index it.

As of 2026-09-07, the user explicitly requested that future releases update only this personal website. Stop synchronizing the separate ChatGPT Sites deployment; leave that existing deployment unchanged unless the user asks otherwise. This supersedes prior dual-destination publishing instructions.

The dashboard has its own stylesheet and runtime in `public/checkmi/`. Next rewrites `/checkmi/` to its static `index.html`; the site's existing trailing-slash policy redirects `/checkmi` to `/checkmi/`. Do not wrap it in the personal site's layout or add an iframe. HTTPS JSON imports retain their browser CORS restrictions. Only `/checkmi/:path*` allows HTTPS `connect-src`; preserve the other global security directives.

Authoritative source is the sibling workspace `AI经济性测算项目/bi-dashboard`. The original Excel and full extraction remain in that workspace and must not be copied here. Business documentation is maintained there and mirrored into `public/checkmi/业务逻辑说明.md`. The built template and bounded example data are part of the requested dashboard.

To update:

1. Implement and verify in the dashboard source repository, then commit the exact source.
2. Run `pnpm build:checkmi` there. It produces `dist/checkmi` without changing the Sites build.
3. Run `node scripts/sync-checkmi.mjs <absolute dashboard dist/checkmi path> <full source HEAD>` in this repository. It copies only the validated entry, entry and lazy-loaded JS/CSS assets, icon, template and business document, and records hashes in `docs/checkmi-release.json`.
4. Run the route/asset contract, lint and production build. With the built site running, use `node scripts/verify-checkmi.mjs <origin>` to verify `/checkmi`, `/checkmi/`, both downloads, referenced assets, headers and absence of a listing entry by HTTP. Imported asset bytes are preserved by the scoped `.gitattributes` rule.
5. Commit and push to `main` using the site's existing Vercel Git integration, then confirm deployment status and the live route.

Do not edit minified assets. No uploaded files or saved scenarios are sent to the site's server by this tool. They remain in the browser page session; refresh restores the example baseline.

## Validation receipt · 2026-09-07

- Upstream: 36 economics/import/comparison/P&L tests passed; TypeScript and `/checkmi/` production build passed.
- Personal site: 23 route, security and release checks passed; production build and TypeScript passed. Lint had no errors; four pre-existing Goalkeeper unused-variable warnings remain.
- Local production HTTP: `/checkmi` redirects to `/checkmi/`; standalone HTML, all six deployed files, both downloads and scoped CSP match. Homepage and sitemap remain available without a checkmi entry. No browser interaction or visual QA was performed.

## Current page structure

Overview, project/model portfolio, scenario comparison, cash snapshot, P&L, data/methodology last. The fixed control deck has native page tabs on the first row and a compact operating-parameter trigger plus project/year/model/gate/country filters on the second. Nav and filter strips scroll horizontally when narrow. The editor expands below the deck in normal document flow; opening from a scrolled position returns to the top. The Collapsible root spans all page panels to keep the deck sticky; collapsing preserves assumptions and snapshots. Per-page hero headings stay omitted. P&L body rows are compact (roughly 29px for one-line subjects), without repeated source-row labels; optional subject drilldown still exposes provenance. Portfolio and coverage use the same upstream economics engine; see the synchronized business document for formulas and boundaries.

Only baseline and user-adjusted live conventions are provided; no system-authored parameter presets. The user can restore baseline or preserve their own adjusted snapshots for comparison. Operating cards now have metric-specific tones, related facts and neutral baseline deltas; these styles never assign a favorable/adverse rating.

Analytical text uses objective metric names, units, scope and data boundaries. Reading-order suggestions, rhetorical titles and duplicate scenario-update notes have been removed; detailed calculation sequence remains in Data & Methodology and the business document.

## P&L Excel export revision · 2026-09-07

Operating cards appear only on overview. P&L opens directly to the ledger beneath shared controls. The global result-export action/code is removed; P&L retains a styled .xlsx export of the chosen scope, view, unit and grouping. It includes every visible/off-screen ledger group and a separate source/assumptions sheet, preserving raw numbers, percent/percentage-point formats, null/zero distinctions, neutral hierarchy colors, frozen headings and print titles. It is a numeric snapshot, not a formula model.

ExcelJS is loaded on demand. `sync-checkmi.mjs` validates and copies all regular flat JS/CSS assets from the built assets directory, including dynamic imports. Do not return to copying only index.html references; that breaks Excel export online. The release manifest and HTTP verification must include all lazy chunks. Upstream now has 41 passing tests, including five XLSX readback cases; actual workbook top/EBIT/assumption renders were inspected separately from browser QA.

## Compact summaries and account bridges · 2026-09-07

P&L uses one toolbar for view/unit/group selectors and XLSX export; remove its visible title, subtitle, counts and scroll prompt. Keep its accessible name, ledger and source drilldown. Overview shortcuts for MIX, loss count and safety margin are removed; their destination tabs remain. Summary cards across overview, portfolio/coverage and cash use reduced spacing.

Scenario comparison adds gross and EBIT waterfalls over two visible snapshots. The signed account differences reconcile to existing result anchors, preserving cost/expense residuals, no-data versus zero-volume losses, and scope disclosure. A labelled focused scale shows small movements; crossing zero retains the zero line. These are account variances, not causal attribution to individual parameters. Upstream has 45 passing tests; actual component SVGs were rendered separately from browser QA.

## Full-page ledger and comparison order · 2026-09-07

Main P&L is a full document-flow table, with no height-limited inner scroll pane. The two header rows stick below the measured global deck; their row offsets track actual wrapping. Wide model/year columns use document horizontal scrolling with a sticky subject column and viewport-width navigation/controls. Compact normal model columns expand with the viewport. Keep observer cleanup, scrollbar-aware width and main-table selector specificity; the optional source-record dialog is separate. Profit-scale bars and annual charts now precede the account waterfalls. Export/calculation behavior is unchanged.

## Scoped assumptions and named snapshots · 2026-09-07

Upstream supports six operating percentage overrides per model-year record, chosen independently of view filters. Local values replace global defaults relative to source, with per-field inheritance reset and immutable snapshot copies. Totals, MIX, annual results, portfolio, P&L and break-even share effective row assumptions. Break-even follows adjusted volume MIX; all-zero volume falls back to source MIX. Fixed-mode/group/tax stay global. Export's existing assumptions sheet includes the relevant local scope and numeric percentages.

Scenario names are required and collision-safe; stable UUIDs drive chart state and removal. Names appear in charts, legends, waterfall options and saved tables. Removed repeated retention copy; existing ephemeral/latest-four behavior remains. Break-even is rebuilt around quantity/threshold and annual EBIT comparison, with collapsed methodology. Upstream 51 calculation/import/export tests pass. The model-year line/bar/table proposal is design-only and awaits business review; do not publish it as implemented functionality.

## Batch scope and model-year comparison · 2026-09-07

Upstream now ships the previously reviewed model comparison at the top of the portfolio tab, plus an overview shortcut. Lines, focused-year bars and matrix share five metrics and baseline/current/model selection; matrix drilldown preserves full dimensions and convention/unit. Project cards/details remain collapsed, old static top-ten bars are replaced. Multi-select year/model editing uses the shared slider/input even for mixed values; selected sets intersect and retain immutable per-field override behavior. Fifty-five upstream tests pass. Public route, scope and no-entry policy remain unchanged.

## Independent model rows and fixed total Mix · 2026-09-07

Parameter editor defaults to independent model rows with a metric selector, sliders/numeric fields and optional model-year split. Total/Mix mode fixes an explicit project/country/gate/year scope, supports integer total vehicles, proportional balancing of unlocked model shares, and share locks. Multiple disjoint scopes may coexist; view filters never renormalize their allocations. Captured model-year volume profiles define annual distribution. All operating views/export use the same materialized integer quantities; raw volume percentages resume when a plan is removed. Named snapshots include plans and locks; reset/import clear them. Cash remains independent. See the mirrored business document and upstream docs/volume-mix.md. Source build and full regression suite are required before syncing; no browser interaction QA is claimed.

Saved assumptions may now be selected independently as primary/reference across overview, portfolio, resilience and P&L. Both are recalculated under the same current view filters; this does not mutate the saved original snapshot or current editing state. Editing returns primary to live current, applying restores the saved settings/scope, deleting a selected ID falls back safely. All role labels and Excel headers use actual scenario names; difference export includes both numeric assumption sets. Standalone comparison retains the original saved scope/results. Upstream 69 regressions pass.

## Shared parameter surface · revision 15

Upstream replaces per-model rows and metric/mode switching with one always-visible six-field grid. Empty model/year selectors mean global defaults; a constrained scope edits only intersecting records. Existing raw local values appear as clickable model shortcut chips that restore edited scope without applying/copying parameters. Total/Mix defaults collapsed below the grid; allocation and saved-scenario rules remain unchanged. All-covered volume controls link to Mix. Reset/import restore editor defaults. Sync source business documentation and both output chunks; no browser QA is claimed.

## Optional names and direct P&L choice · revision 16

Scenario titles are optional; blank/whitespace gets the first unused `情景 N` starting at 1. Preserve explicit-name normalization and UUID identity. P&L's 查看数据 directly selects baseline/current/any saved scenario; difference view reveals the two comparison choices. Selection reuses shared scenario state, current filters and effective assumptions without applying a snapshot. Excel keeps exact selected labels and parameters. Remove the duplicate global scenario row on P&L. Break-even page, overview card, DataView formula and dedicated component/styles are removed; six tabs remain. Business documentation is synchronized. Only the personal website is published; do not sync Sites.

Revision 16 also replaces the raw local audit with explicit target selection and grouped numeric edit records (full model identity + identical override vector + exact years), editable/removable per record group. Mix expands directly to an unpersisted current-volume preview; actual edits create/update a disjoint allocation, keeping original economic rules and snapshots. No creation wizard. Scope controls stay read-only; overlap warnings route to existing plans. Locks use clear automatic/held-share labels; reset clears preview selectors. No browser interaction QA is claimed.

## Overview widget and metric grouping · revision 17

Restore the overview break-even widget only; the standalone page remains removed. It follows the selected primary scenario, current scope and effective Mix/local settings. Place the scenario pair to the right of filters in one horizontally scrollable toolbar within the sticky deck. Remove the supporting 项目汇总与经营明细 disclosure/component. Group profit comparison bars by EBIT and net profit, with scenarios as the series; use the same scenario colors as annual lines. Keep comparison filters, signed/null semantics, full ledger/export and cash boundaries unchanged. Business documentation is synchronized; publish only this personal route.

## Compact Mix, unit profit lines and special adjustments · revision 18

Total vehicles now sits beside allocation years; compact model rows retain all Mix controls and source quantities. Overview gross/EBIT charts overlay annual weighted per-vehicle lines (right yuan/vehicle axis) on total bars (left 100m-yuan axis). Both selected scenarios share filters and show unit differences even if totals match; zero-volume unit values are gaps.

Group allocation is now mandatory for baseline and every scenario, superseding older toggle instructions. Source expenses/EBIT omit row70; upstream adds it exactly once and recomputes annual tax/net profit. Preserve raw workbook validation/cash snapshots. Special adjustments keeps global fixed-cost mode and income tax; a blank disabled tariff-rate placeholder has no calculation or snapshot effect. XLSX notes and business doc use the same rule. Publish only /checkmi/ without navigation entry; Sites stays unchanged.

## Linked sales quantity and compact Mix cards · revision 19

The active Mix pool total is editable directly in Sales Quantity via slider/numeric input, synchronized with the total beside allocation years. Shared read-only selection keeps exact disjoint pool identity; changing total preserves shares, locks and annual weights. Target year/model selectors are always visible. Mix model cards use 3/2/1 columns. Every dashboard line now uses monotoneX smoothing with original points and null gaps. No change to mandatory group allocation, tax, cash data or Excel values. Source business/Agent notes are synchronized; publish only this direct personal route.

The revision 19 package also replaces the flat default operating example with labelled deterministic model/year demo inputs. Source workbook/JSON and user imports remain untouched; cash snapshots stay original. Demo ledger amounts are rebased to source adapter semantics so mandatory group is included once, and business documentation separates demo results from original-workbook reconciliation.

## Readable lifecycle scales and demo tuning

Lifecycle axes now use explicit zero-inclusive nice ticks and padding, formatted labels and measured-label gutters; raw maxima no longer clip. Demo quantity profiles stay unchanged while price/BOM/expense paths become gradual; unit EBIT is approximately 3149/3595/3888/3793/3461 yuan. Values still flow through the same engine and P&L, with original Excel, imports and cash snapshots untouched. Business documentation is synchronized. Publish only the existing direct /checkmi/ route without adding navigation; Sites stays unchanged.

## Checkmi filter-aware charts · revision 21

Single-year overview hides unchanged lifecycle metrics while retaining actual scenario/unit differences. Model/scenario annual lines hide without two effective years; model bars and scenario profit bars/waterfalls preserve meaningful cross-category comparison. One-model bars also hide, leaving the full numeric matrix and P&L drilldown. Hidden slots collapse, expanded scopes restore charts, and no filters, assumptions or snapshots reset. Saved scenarios retain their captured scope; cash remains independent. Business/Agent docs are synchronized; publish only the existing direct /checkmi/ route without navigation entries or Sites updates.

## Checkmi break-even arrow · revision 22

The overview threshold now shows reference vehicles → selected vehicles with actual scenario names and a signed vehicle-count difference. Both sides use the same filtered records but their own drivers/effective local and Mix assumptions. Round display counts to integer vehicles; displayed delta equals displayed right minus left, with raw thresholds unchanged. Unavailable/unit-mode sides remain gaps and suppress the delta. Remove the obsolete ratio track; retain adjustment action and all financial/P&L/cash rules. Business and Agent documents are synchronized; publish only direct /checkmi/ without a navigation entry or Sites update.

## Conditional checkmi break-even comparison · revision 23

Supersedes revision 22's unconditional arrow: unchanged effective assumptions retain the original single threshold in ten-thousand vehicles, ratio track and scenario volume. Only differing settings within the viewed records show the reference → selected arrow and signed change; reset or equivalent saved settings restores the plain view. Effective quantity takes precedence over volume percentage, names and out-of-scope edits do not trigger comparison. Changed settings with equal thresholds retain zero change. Economic calculations and snapshot/P&L/cash behavior remain intact. Business doc 1.23 and Agent notes are synchronized; publish only direct /checkmi/ and verify the exact artifacts by HTTP.

## Checkmi three-stage operating waterfalls · revision 24

Overview adds MSRP → net revenue and net revenue → gross before the existing gross → EBIT card. All use the same selected, filtered Result as headline cards/P&L: calculated MSRP sales amount + VAT + deductions = revenue, then seven signed cost groups = gross. Preserve residuals, mandatory group, explicit Mix quantities, zero-volume fixed costs, negative profit and empty-data distinction. Reuse the existing SVG palette and mark format; adapt spacing to four/nine/six steps, with wider cost card and stacked narrow layout. Business doc 1.24 and source Agent/chart notes are synchronized. No financial formula, source Excel, cash snapshot, homepage entry or Sites change; publish only /checkmi/ with exact source provenance and HTTP verification.

## Annual P&L and detailed income deductions · revision 25

P&L now offers model or annual summaries. Annual mode merges selected models by year within each project/country/gate, sorts chronologically and uses annual quantity/revenue denominators. Default 25 model-years become five year groups plus total. XLSX mirrors annual grouping with 年度损益表 naming, preserving numeric precision, formats, colors, frozen headers and scenario assumptions. Revenue waterfall expands five provided deduction subjects, plus nonzero reserved subjects and any signed unallocated balance; no parent double-counting or invented child data. Revenue/cost cards are equal width with adaptive SVG spacing. Business doc1.25 and Agent/chart notes are synchronized; source economics, original Excel, cash and direct-only personal route remain unchanged. No Sites synchronization.

## Checkmi waterfall hover detail · revision 26

Overview's three operating waterfalls retain only parent accounts (four/nine/six bars). Hover or click opens a compact panel beside the bar: signed yuan total, diverging horizontal composition stack, matched subject names and amounts. Income deduction children move out of the main chart; manufacturing/selling fixed-variable details, R&D, taxes, logistics, BOM and other-cost/expense residuals reconcile to each parent. Group allocation remains included once. Missing detail is labelled as unallocated, positive credits and zero-net offsets retain both signs. Keyboard open/dismiss, portal collision handling and fresh scoped-result lookup preserve reading/filter behavior. Business doc1.26 and source Agent/chart notes are synchronized. Annual P&L and styled Excel remain intact; no economic formula/source/cash or scenario-difference bridge changes. Publish only direct /checkmi/ without a navigation entry or Sites update.

## Checkmi vertical detail and page-entry motion · revision 27

Hover detail now matches the main chart's亿元 unit, sorts subjects by descending magnitude and uses a vertical composition column. Amount labels sit over the column with corresponding names at right; small segments keep exact heights and use leader-connected label spacing. Signed values, zeros and unallocated residuals remain. All overview/model/scenario/cash bars and lines enter concurrently in750ms, with no stagger; returning to a page replays through existing panel unmounting. Reduced-motion settings show final results directly. Business doc1.27 and source Agent/chart notes are synchronized. Financial calculations, annual P&L and styled XLSX remain intact. Focused local-browser previews verified the new detail and entry/re-entry behavior; publish only direct /checkmi/ without navigation or Sites changes.

## Checkmi synchronized markers and redesigned detail · revision 28

Progressive line rendering now shares one750ms reveal window across smooth paths, ordinary/model-shape markers and active hover markers; points no longer appear ahead of the curve. Keep page re-entry replay, reduced-motion behavior, dashed comparisons and gaps. Hover composition uses a compact360px surface, restrained olive/sage tones, unboxed amounts on the column and names at right. Thin components retain true heights and get aligned annotations below; equal manufacturing accounts fit directly inside the stack, all-zero composition collapses the blank plot. Business doc1.28/source Agent/chart notes are synchronized. Focused browser checks cover all four chart pages, custom/active marker clipping, model-filter updates and three density cases; financial/P&L/Excel/cash/source logic is unchanged. Publish only direct /checkmi/ with exact hashes; no homepage/nav/catalog or Sites update.

## Immediate checkmi hover detail · revision 29

Hover detail now opens fully and dismisses without visual entry/exit/reveal animation. Its layout, signed amounts, sort, tiny-account annotations and pointer/keyboard handling stay unchanged. All main-chart750ms bar/line/marker motion remains. Business doc1.29 and Agent/chart notes are synchronized. Only /checkmi/ is updated; no financial/export logic, navigation/catalog entry or Sites synchronization.

## Continuous responsive waterfall and ordered entry · revision 30

The two overview income/cost cards become one12-account MSRP → net revenue → gross chart. Net revenue is a zero-anchored intermediate subtotal, carried into subsequent costs without adding it again. Preserve the6-account EBIT bridge, break-even widget and all instant hover detail. Overview/scenario waterfalls share a width-aware native plot: readable columns on wide panels, sequential rows with name/amount columns on narrow panels, without SVG minimum widths or sideways chart scrolling. Their entry-only750ms reveal follows account order and includes connectors/labels, replacing sign-dependent per-bar growth. Financial engine, data, P&L/export and smooth-line markers are unchanged. Business doc1.30 and source Agent/chart notes are synchronized;95 source regressions and focused390px browser previews cover the changes. Publish only direct /checkmi/ with exact hashes; no navigation/catalog entry or Sites update.

## Total bars without duplicate detail · revision 31

All total/subtotal waterfall bars (MSRP, net revenue, gross, EBIT) retain their figures, values and entry motion but have no hover/click/keyboard detail, since the main path already describes their composition. Non-total deduction/cost/expense bars retain immediate detail. Semantic total flags govern both trigger rendering and fresh popup lookup; no financial mapping, source data, export or responsive layout changes. Static React rendering verifies all totals are noninteractive and all other triggers remain across normal/zero/loss/scoped cases. Business doc1.31 and source Agent/chart notes are synchronized. Publish only direct /checkmi/ with exact hashes; no navigation/catalog entry or Sites update.

## Frozen expanded checkmi parameters · revision 32

The expanded parameter editor now belongs to the sticky navigation/filter deck, so scrolling result charts leaves controls available. Cap its visible height using the viewport and separately measured toolbar, and scroll longer Mix/special/save contents internally; the collapse trigger remains outside that scroll area. Measure the full deck for P&L header offsets, including open/close height changes. The nested editor follows its parent width in the wide P&L, and the Mix shortcut scrolls within it. Browser checks cover scrolled live edits, expanded/collapsed P&L headers,390px overflow and save reachability, plus cash-page suppression. Business doc1.32 and source Agent notes are synchronized. No financial/export/source data or Sites changes; publish only direct /checkmi/ with exact hashes.

## Model-analysis navigation · revision 33

Rename the visible portfolio tab to 车型分析, since it presents model-level metrics and annual comparisons. Preserve the internal key and existing scope filters, charts, P&L links and financial calculations. Business doc1.33, source Agent notes and the model-comparison design document use the same label. Publish only direct /checkmi/; no homepage/navigation/catalog entry or Sites update.

## Compact parameter saving controls · revision 34

Move the scenario name and save form beside model/year scope at the top of the expanded editor. Narrow screens wrap the form below scope but keep input/button together. Reset and view-comparison move to a compact tools row, removing the old two bottom rows and reducing spacing; desktop default editor height drops from383px to273px. Existing automatic naming, named saves, close-and-compare navigation and frozen deck/P&L offsets remain. Browser verification covers both saves, desktop/narrow width and the table header. Business doc1.34 and source Agent notes are synchronized; keep 车型分析 naming and direct-only /checkmi/ publication, without financial/export/Sites changes.

## Smooth Mix and special-adjustment sections · revision 35

Both inner parameter sections now expand/collapse through measured240ms height transitions with matching arrow rotation. Existing Base UI primitives keep hidden editors mounted, retain entered values and handle reversed transitions; the sales-to-Mix shortcut locates the section after expansion, with immediate reduced-motion behavior. The frozen height cap and compact save heading remain. Source README/Agent notes record smooth interaction as an ongoing acceptance requirement, preserving immediate hover exceptions. Browser checks cover intermediate/final heights, reversal, retained tax/Mix inputs, reset and narrow layout. Business doc1.35 is included; financial/export data and Sites remain unchanged. Publish only direct /checkmi/.

Revision38 personal checks:16 route/release/deployment tests passed; production build and TypeScript completed. ESLint has0 errors and4 existing Goalkeeper warnings.

Revision39 personal validation:16 release/routing/deployment tests pass;37-page production build and TypeScript complete. ESLint has0 errors and4 existing Goalkeeper warnings.

Revision40 personal validation:16 route/release/deployment checks and37-page build passed. ESLint0 errors,4 existing unrelated Goalkeeper warnings.
