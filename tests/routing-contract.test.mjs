import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { readAllSiteStylesheets, readRouteStylesheets } from "./helpers/site-stylesheets.mjs";

const nextConfig = await readFile(new URL("../next.config.ts", import.meta.url), "utf8");
const packageJson = await readFile(new URL("../package.json", import.meta.url), "utf8");
const sitemap = await readFile(new URL("../src/app/sitemap.ts", import.meta.url), "utf8");
const globals = await readFile(new URL("../src/app/globals.css", import.meta.url), "utf8");
// Removed styles must not come back in any stylesheet, global or route-level.
const siteStyles = await readAllSiteStylesheets();
// What /thinking-lab loads, in cascade order: globals.css, then thinking-lab.css.
const thinkingStyles = await readRouteStylesheets("thinkingLab");
const clientShell = await readFile(new URL("../src/components/ClientShell.tsx", import.meta.url), "utf8");
const navigation = await readFile(new URL("../src/components/layout/SiteNavigation.tsx", import.meta.url), "utf8");
const thinkingClient = await readFile(new URL("../src/components/thinking/ThinkingLabIndex.tsx", import.meta.url), "utf8");
const thinkingLabContent = await readFile(new URL("../src/lib/data/thinkingLabContent.ts", import.meta.url), "utf8");
const subtitleWorkbenchPage = await readFile(
  new URL("../src/app/tools/subtitle-workbench/page.tsx", import.meta.url),
  "utf8"
);
const { default: buildSitemap } = await import("../src/app/sitemap.ts");
const { getRouteChrome } = await import("../src/lib/site/route-chrome.ts");
const { resolveThinkingLabView } = await import("../src/lib/data/thinkingLabView.ts");
const { siteUrl, sitePageUrl } = await import("../src/lib/site/config.ts");
const sitemapUrls = buildSitemap().map((entry) => entry.url);
const marginAnalysisPage = await readFile(
  new URL("../src/app/finance/margin-analysis/page.tsx", import.meta.url),
  "utf8"
);

test("next config contains permanent redirects for old thinking routes", () => {
  assert.match(nextConfig, /source:\s*"\/ai"/);
  assert.match(nextConfig, /destination:\s*"\/thinking-lab"/);
  assert.match(nextConfig, /source:\s*"\/essays"/);
  assert.match(nextConfig, /source:\s*"\/article\/ai\/:slug"/);
  assert.match(nextConfig, /source:\s*"\/article\/essays\/:slug"/);
  assert.match(nextConfig, /permanent:\s*true/);
});

test("sitemap uses thinking lab and no retired list pages", () => {
  assert.match(sitemap, /\/thinking-lab/);
  for (const retired of ["/ai", "/essays", "/explore"]) {
    assert.equal(sitemapUrls.some((url) => url === siteUrl(retired) || url.startsWith(siteUrl(`${retired}/`))), false, retired);
  }
});

test("route transition shell keeps fixed finance tool pages full height", () => {
  assert.match(globals, /\.page-transition-shell\s*\{[^}]*min-height:\s*100vh[^}]*min-height:\s*100dvh/s);
});

test("route transition shell does not trap fixed finance tool controls", () => {
  assert.doesNotMatch(siteStyles, /\.page-transition-shell\s*\{[^}]*will-change:\s*transform/s);
});

test("subtitle workbench route opens the hosted app directly instead of embedding it", () => {
  assert.match(subtitleWorkbenchPage, /https:\/\/yptt-subtitle-workbench\.hf\.space\//);
  assert.match(subtitleWorkbenchPage, /redirect\(SUBTITLE_WORKBENCH_URL\)/);
  assert.match(subtitleWorkbenchPage, /视频字幕与总结工作台/);
  assert.doesNotMatch(subtitleWorkbenchPage, /<iframe/);
  assert.doesNotMatch(subtitleWorkbenchPage, /allow="clipboard-read; clipboard-write"/);
  assert.doesNotMatch(subtitleWorkbenchPage, /subtitle-workbench-back-link/);
  assert.doesNotMatch(subtitleWorkbenchPage, /subtitle-workbench-open-link/);
  assert.doesNotMatch(subtitleWorkbenchPage, /target="_blank"/);
  assert.doesNotMatch(subtitleWorkbenchPage, /直接打开工作台/);
  assert.doesNotMatch(subtitleWorkbenchPage, /subtitle-workbench-topbar/);
  assert.doesNotMatch(subtitleWorkbenchPage, /<h1>/);
  assert.doesNotMatch(siteStyles, /\.subtitle-workbench-page\s*\{/);
  assert.doesNotMatch(siteStyles, /\.subtitle-workbench-back-link\s*\{/);
  assert.doesNotMatch(siteStyles, /\.subtitle-workbench-open-link\s*\{/);
  assert.doesNotMatch(siteStyles, /\.subtitle-workbench-frame-shell\s*\{/);
  // The route only redirects off-site, so it stays out of the sitemap.
  assert.equal(sitemapUrls.includes(sitePageUrl("/tools/subtitle-workbench")), false);
  assert.match(thinkingLabContent, /href:\s*"\/tools\/subtitle-workbench"/);
  assert.match(thinkingLabContent, /title:\s*"视频字幕与总结工作台"/);
  assert.doesNotMatch(thinkingClient, /thinking-tool-entry/);
  assert.deepEqual({ ...getRouteChrome("/tools/subtitle-workbench/") }, { navigation: false, assistant: false, decorations: false });
});

test("margin analysis iframe carries a static asset version", () => {
  assert.match(marginAnalysisPage, /MARGIN_ANALYSIS_TOOL_VERSION\s*=\s*"20261129-upload-fields"/);
  assert.match(
    marginAnalysisPage,
    /src=\{`\/tools\/margin-analysis\/index\.html\?v=\$\{MARGIN_ANALYSIS_TOOL_VERSION\}`\}/
  );
});

test("thinking lab separates usable tools from reading content", () => {
  assert.match(thinkingClient, /thinking-main-grid/);
  assert.match(thinkingClient, /thinking-content-panel/);
  assert.match(thinkingClient, /thinking-tools-panel/);
  const tool = { slug: "study-cards", title: "T", description: "", href: "/tools/study-cards/", source: "hosted-tool" };
  const article = { slug: "a", title: "A", description: "", href: "/thinking-lab/a/", legacyCategory: "ai" };
  const view = resolveThinkingLabView([tool, article]);
  assert.deepEqual(view.toolItems, [tool]);
  assert.deepEqual(view.visibleArticles, [article]);
  assert.match(thinkingClient, /打开工具/);
  assert.match(thinkingClient, /阅读/);
  assert.match(thinkingClient, /thinking-tool-card/);
  assert.match(thinkingClient, /thinking-article-card/);
  assert.doesNotMatch(thinkingClient, /style=\{\{/);
  assert.match(thinkingStyles, /\.thinking-main-grid\s*\{/);
  assert.match(thinkingStyles, /\.thinking-content-panel\s*\{/);
  assert.match(thinkingStyles, /\.thinking-tools-panel\s*\{/);
  assert.match(thinkingStyles, /\.thinking-tool-card\s*\{/);
  assert.match(thinkingStyles, /\.thinking-article-card\s*\{/);
  assert.doesNotMatch(thinkingClient, /thinking-filters/);
  assert.doesNotMatch(thinkingClient, /thinking-mobile-filters/);
  assert.doesNotMatch(thinkingClient, /thinking-article-head/);
  assert.doesNotMatch(siteStyles, /\.thinking-filters\s*\{/);
  assert.doesNotMatch(siteStyles, /\.thinking-article-head/);
});

test("thinking lab is a compact two-column index with article chips and quick tools", () => {
  assert.match(thinkingClient, /TOOLS & THINKING/);
  assert.match(thinkingClient, /className="thinking-index-title"/);
  assert.match(thinkingClient, /AI 工具、创作片段与思考记录。/);
  assert.match(thinkingClient, /thinking-index-shell/);
  assert.match(thinkingClient, /thinking-filter-chips/);
  assert.match(thinkingClient, /快捷工具/);
  assert.match(thinkingClient, /英文文章 → 单词卡/);
  assert.match(thinkingClient, /视频\/音频 → 字幕总结/);
  assert.doesNotMatch(thinkingClient, /thinking-tool-detail/);
  assert.doesNotMatch(thinkingClient, />适合</);
  assert.doesNotMatch(thinkingClient, />解决</);
  assert.match(
    thinkingStyles,
    /\.thinking-index-shell\s*\{[^}]*width:\s*min\(100%\s*-\s*48px,\s*1160px\)/s
  );
  assert.match(
    thinkingStyles,
    /\.thinking-main-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*7fr\)\s*minmax\(280px,\s*3fr\)/s
  );
  assert.match(
    thinkingStyles,
    /\.thinking-index-hero\s*\{[^}]*min-height:\s*clamp\(120px,\s*18vh,\s*160px\)/s
  );
  assert.doesNotMatch(siteStyles, /\.thinking-tool-detail\s*\{/);
});

test("goalkeeper landscape game is exposed as a thinking lab tool", async () => {
  const goalkeeperPage = await readFile(
    new URL("../src/app/tools/goalkeeper-landscape/page.tsx", import.meta.url),
    "utf8"
  );
  const goalkeeperRuntime = await readFile(
    new URL("../src/app/tools/goalkeeper-landscape/GoalkeeperLandscapeRuntime.tsx", import.meta.url),
    "utf8"
  );
  const gameIndex = await readFile(
    new URL("../public/tools/goalkeeper-landscape/index.html", import.meta.url),
    "utf8"
  );
  const gameManifest = JSON.parse(await readFile(
    new URL("../public/tools/goalkeeper-landscape/manifest.webmanifest", import.meta.url),
    "utf8"
  ));
  const gameScriptPath = new URL("../public/tools/goalkeeper-landscape/assets/index-Ds-geQL2.js", import.meta.url);
  const gameScript = await stat(gameScriptPath);
  const gameScriptSource = await readFile(gameScriptPath, "utf8");
  const gameStylePath = new URL("../public/tools/goalkeeper-landscape/assets/index-DhRuZvfa.css", import.meta.url);
  const gameStyles = await stat(gameStylePath);
  const gameStyleSource = await readFile(gameStylePath, "utf8");
  const gameDir = new URL("../public/tools/goalkeeper-landscape/", import.meta.url);
  const release = JSON.parse(await readFile(new URL("runtime-assets.json", gameDir), "utf8"))["index.html"];
  assert.equal(release.isEntry, true);
  assert.equal(new URL(release.file, gameDir).href, gameScriptPath.href);
  assert.equal(new URL(release.css[0], gameDir).href, gameStylePath.href);
  const gameWasm = await stat(new URL("../public/tools/goalkeeper-landscape/vendor/rapier_wasm3d_bg.wasm", import.meta.url));
  const musicTrack = await stat(
    new URL("../public/tools/goalkeeper-landscape/audio/mixkit-sports-rock-78.mp3", import.meta.url)
  );
  const audioSources = await readFile(
    new URL("../public/tools/goalkeeper-landscape/audio/SOURCES.md", import.meta.url),
    "utf8"
  );

  assert.doesNotMatch(goalkeeperPage, /redirect\(/);
  assert.match(goalkeeperPage, /import GoalkeeperLandscapeRuntime/);
  assert.match(goalkeeperPage, /GOALKEEPER_SCRIPT_SRC/);
  assert.match(goalkeeperPage, /GOALKEEPER_STYLESHEET_HREF/);
  assert.match(goalkeeperPage, /manifest:\s*"\/tools\/goalkeeper-landscape\/manifest\.webmanifest"/);
  assert.match(goalkeeperRuntime, /index-Ds-geQL2\.js/);
  assert.match(goalkeeperRuntime, /goalkeeperRuntime/);
  assert.match(goalkeeperRuntime, /dispose\?\.\(\)/);
  assert.match(goalkeeperRuntime, /goalkeeperActiveMountId/);
  assert.match(goalkeeperRuntime, /goalkeeperRuntimeMountId/);
  assert.match(gameScriptSource, /goalkeeperActiveMountId/);
  assert.match(gameScriptSource, /goalkeeperRuntimeMountId/);
  assert.match(gameScriptSource, /hardware-msaa-plus-smaa/);
  assert.match(gameScriptSource, /adaptive-retina-render-target/);
  assert.match(goalkeeperPage, /index-DhRuZvfa\.css/);
  assert.match(goalkeeperPage, /开始后自动横屏/);
  assert.match(goalkeeperPage, /screen-orientation/);
  assert.match(goalkeeperPage, /x5-orientation/);
  assert.match(goalkeeperPage, /x5-fullscreen/);
  assert.match(goalkeeperPage, /<GoalkeeperLandscapeRuntime \/>/);
  assert.match(goalkeeperPage, /id="saveAssistSwitch"/);
  assert.match(goalkeeperPage, /守门挑战/);
  assert.doesNotMatch(goalkeeperPage, /弹力手套/);
  assert.match(goalkeeperPage, /id="gameCanvas"/);
  assert.match(goalkeeperPage, /id="startButton"/);
  assert.doesNotMatch(goalkeeperPage, /id="feedbackToast"/);
  assert.match(goalkeeperPage, /broadcast-scorebug/);
  assert.match(goalkeeperPage, /id="gameHud"/);
  assert.match(goalkeeperPage, /broadcast-scorebug-compact-hud/);
  assert.match(goalkeeperPage, /hud-metric/);
  assert.match(goalkeeperPage, /hud-label/);
  assert.match(goalkeeperPage, /hud-value/);
  assert.match(goalkeeperPage, /id="eventRibbon"/);
  assert.match(goalkeeperPage, /single-match-event-feedback-layer/);
  assert.match(goalkeeperPage, /id="matchStatus"/);
  assert.match(goalkeeperPage, /id="pressureCue"/);
  assert.doesNotMatch(goalkeeperPage, /id="matchAtmosphere"/);
  assert.match(goalkeeperPage, /id="bottomControls"/);
  assert.match(goalkeeperPage, /id="matchProgress"/);
  assert.match(goalkeeperPage, /id="matchProgressFill"/);
  assert.match(goalkeeperPage, /match-progress-hud/);
  assert.match(goalkeeperPage, /id="soundStatus"/);
  assert.match(goalkeeperPage, /match-audio-status-chip/);
  assert.match(goalkeeperPage, /data-ui-system="match-hud-flow-polish"/);
  assert.match(goalkeeperPage, /id="pauseOverlay"/);
  assert.match(goalkeeperPage, /id="pauseResumeButton"/);
  assert.match(goalkeeperPage, /id="pauseHint"/);
  assert.match(goalkeeperPage, /match-pause-coach-hint/);
  assert.match(goalkeeperPage, /id="resultGrade"/);
  assert.match(goalkeeperPage, /id="resultVerdict"/);
  assert.match(goalkeeperPage, /id="resultCoach"/);
  assert.match(goalkeeperPage, /round-result-coach-note/);
  assert.match(goalkeeperPage, /id="finalSaves"/);
  assert.match(goalkeeperPage, /id="finalBestStreak"/);
  assert.match(goalkeeperPage, /id="finalConceded"/);
  assert.match(goalkeeperPage, /id="resultSummary"/);
  assert.match(goalkeeperPage, /result-scoreblock/);
  assert.match(goalkeeperPage, /result-copyblock/);
  assert.doesNotMatch(goalkeeperPage, /id="resultReview"/);
  assert.doesNotMatch(goalkeeperPage, /id="resultTags"/);
  assert.match(goalkeeperPage, /data-difficulty="easy"/);
  assert.match(goalkeeperPage, /data-difficulty="medium"/);
  assert.match(goalkeeperPage, /data-difficulty="hard"/);
  assert.match(goalkeeperPage, /data-difficulty="extreme"/);
  assert.match(goalkeeperPage, /data-mode="timed"/);
  assert.match(goalkeeperPage, /data-mode="penalty"/);
  assert.match(goalkeeperPage, /id="penaltyScoreboard"/);
  assert.match(goalkeeperPage, /id="penaltyTeamKicks"/);
  assert.match(goalkeeperPage, /id="penaltyOpponentKicks"/);
  assert.match(thinkingLabContent, /href:\s*"\/tools\/goalkeeper-landscape"/);
  assert.match(thinkingLabContent, /title:\s*"守门小游戏"/);
  assert.match(thinkingClient, /\"goalkeeper-landscape\":\s*Gamepad2/);
  assert.match(thinkingClient, /横屏守门挑战/);
  assert.deepEqual({ ...getRouteChrome("/tools/goalkeeper-landscape/") }, { navigation: false, assistant: false, decorations: false });
  assert.ok(sitemapUrls.includes(sitePageUrl("/tools/goalkeeper-landscape")));
  assert.match(gameIndex, /\/tools\/goalkeeper-landscape\/assets\/index-Ds-geQL2\.js/);
  assert.match(gameIndex, /\/tools\/goalkeeper-landscape\/assets\/index-DhRuZvfa\.css/);
  assert.match(gameIndex, /\/tools\/goalkeeper-landscape\/manifest\.webmanifest/);
  assert.equal(gameManifest.display, "fullscreen");
  assert.equal(gameManifest.orientation, "landscape");
  assert.match(gameIndex, /id="gameHud"/);
  assert.doesNotMatch(gameIndex, /id="feedbackToast"/);
  assert.match(gameIndex, /id="eventRibbon"/);
  assert.match(gameIndex, /single-match-event-feedback-layer/);
  assert.match(gameIndex, /id="matchStatus"/);
  assert.match(gameIndex, /id="pressureCue"/);
  assert.doesNotMatch(gameIndex, /id="matchAtmosphere"/);
  assert.match(gameIndex, /id="matchProgress"/);
  assert.match(gameIndex, /id="matchProgressFill"/);
  assert.match(gameIndex, /match-progress-hud/);
  assert.match(gameIndex, /id="soundStatus"/);
  assert.match(gameIndex, /match-audio-status-chip/);
  assert.match(gameIndex, /penalty-shootout-score-strip/);
  assert.match(gameIndex, /data-mode="penalty"/);
  assert.match(gameIndex, /data-difficulty="extreme"/);
  assert.match(gameIndex, /data-ui-system="match-hud-flow-polish"/);
  assert.match(gameIndex, /id="pauseOverlay"/);
  assert.match(gameIndex, /id="pauseResumeButton"/);
  assert.match(gameIndex, /id="pauseHint"/);
  assert.match(gameIndex, /match-pause-coach-hint/);
  assert.match(gameIndex, /id="resultGrade"/);
  assert.match(gameIndex, /id="resultVerdict"/);
  assert.match(gameIndex, /id="resultCoach"/);
  assert.match(gameIndex, /round-result-coach-note/);
  assert.match(gameIndex, /id="finalSaves"/);
  assert.match(gameIndex, /id="resultSummary"/);
  assert.match(gameIndex, /result-scoreblock/);
  assert.match(gameIndex, /result-copyblock/);
  assert.doesNotMatch(gameIndex, /id="resultReview"/);
  assert.doesNotMatch(gameIndex, /id="resultTags"/);
  assert.match(gameScriptSource, /difficulty/);
  assert.match(gameScriptSource, /medium/);
  assert.match(gameScriptSource, /penalty-team-goal-audio-cue/);
  assert.match(gameScriptSource, /mixkit-sports-rock-78\.mp3/);
  assert.match(gameScriptSource, /extreme/);
  assert.match(gameScriptSource, /sudden-death/);
  assert.match(gameScriptSource, /stylized-reusable-matchday-kit/);
  assert.match(gameScriptSource, /professional-goalkeeper-academy-court/);
  assert.match(gameScriptSource, /micro-speckled-polymer-floor-goalmouth-shadows/);
  assert.match(gameScriptSource, /academy-polymer-training-surface-pbr/);
  assert.doesNotMatch(gameScriptSource, /poly-haven-cc0-matchday-pbr/);
  assert.doesNotMatch(gameScriptSource, /autumn-field-puresky-1k\.hdr/);
  assert.doesNotMatch(gameScriptSource, /clean-asphalt-normal-gl-1k\.jpg/);
  assert.doesNotMatch(gameScriptSource, /clean-asphalt-roughness-1k\.jpg/);
  assert.ok(musicTrack.size > 1_000_000);
  assert.match(audioSources, /Sports Rock/);
  assert.match(audioSources, /Ahjay Stelino/);
  assert.match(audioSources, /Mixkit Stock Music Free License/);
  assert.match(gameScriptSource, /blue-green-academy-court-no-grass/);
  assert.match(gameScriptSource, /clear-academy-court-no-pitch-stripes/);
  assert.match(gameScriptSource, /field-training-surface/);
  assert.match(gameScriptSource, /psg-midnight-match-ball-texture/);
  assert.match(gameScriptSource, /psg-midnight-navy-university-red-white/);
  assert.match(gameScriptSource, /continuous-wrap-through-thumb-joint/);
  assert.match(gameScriptSource, /retina-close-up-512/);
  assert.match(gameScriptSource, /adaptive-retina-render-target/);
  assert.match(gameScriptSource, /floodlit-terrace-training-ground/);
  assert.match(gameScriptSource, /broadcast-matchday-polish-kit/);
  assert.match(gameScriptSource, /three-rounded-box-beveled-prop-kit/);
  assert.match(gameScriptSource, /three\/addons\/geometries\/RoundedBoxGeometry/);
  assert.match(gameScriptSource, /cohesive-goalkeeper-training-lane/);
  assert.match(gameScriptSource, /flush-court-runoff/);
  assert.doesNotMatch(gameScriptSource, /training-lane-safety-barrier|perimeter-steel-railing/);
  assert.match(gameScriptSource, /purpose-built-launcher-service-zone/);
  assert.match(gameScriptSource, /training-lane-ball-rack/);
  assert.match(gameScriptSource, /training-lane-control-cabinet/);
  assert.doesNotMatch(gameScriptSource, /cohesive-autonomous-ball-launcher/);
  assert.doesNotMatch(gameScriptSource, /feed-aim-launch-without-operator-clutter/);
  assert.match(gameScriptSource, /rounded-posts-with-tensioned-net/);
  assert.match(gameScriptSource, /warm-stadium-three-point/);
  assert.match(gameScriptSource, /three-sky-atmospheric-training-ground/);
  assert.match(gameScriptSource, /three-official-sky-shader/);
  assert.match(gameScriptSource, /three\/addons\/objects\/Sky/);
  assert.match(gameScriptSource, /training-ground-atmospheric-sky/);
  assert.match(gameScriptSource, /environmentSystem/);
  assert.match(gameScriptSource, /micro-speckled-academy-polymer-surface/);
  assert.match(gameScriptSource, /#5a8378/i);
  assert.match(gameScriptSource, /synthetic-polymer-floor-no-turf-blades/);
  assert.match(gameScriptSource, /#68737b/);
  assert.match(gameScriptSource, /three-spotlight-broadcast-rig/);
  assert.match(gameScriptSource, /stadium-spotlight-rig/);
  assert.match(gameScriptSource, /matchday-feedback-kit/);
  assert.match(gameScriptSource, /match-progress-hud/);
  assert.match(gameScriptSource, /matchProgressFill/);
  assert.match(gameScriptSource, /aria-hidden/);
  assert.match(gameStyleSource, /\.match-progress\{[^}]*opacity:0;[^}]*transform:translate\(-50%,8px\)/);
  assert.match(gameStyleSource, /\.match-progress\.is-visible\{opacity:1;transform:translate\(-50%\)/);
  assert.match(gameScriptSource, /single-match-event-feedback-layer/);
  assert.match(gameScriptSource, /match-audio-status-chip/);
  assert.match(gameScriptSource, /match-pause-coach-hint/);
  assert.match(gameScriptSource, /round-result-coach-note/);
  assert.match(gameScriptSource, /caught-save-drop-replay/);
  assert.match(gameScriptSource, /parried-save-deflection-replay/);
  assert.match(gameScriptSource, /height-aware-ball-shadow/);
  assert.match(gameScriptSource, /attached-ball-spin-glint-kit/);
  assert.match(gameScriptSource, /feedback-ball-spin-glint/);
  assert.match(gameScriptSource, /attached-ball-speed-ribbon-kit/);
  assert.match(gameScriptSource, /feedback-ball-speed-ribbon/);
  assert.doesNotMatch(gameScriptSource, /aiming-guide|shot-helper|trajectory-helper/);
  assert.match(gameScriptSource, /localized-net-ripple/);
  assert.match(gameScriptSource, /localized-net-pocket-deformation/);
  assert.match(gameScriptSource, /localized-net-cord-tension-shimmer/);
  assert.match(gameScriptSource, /glove-impact-compression-rebound/);
  assert.match(gameScriptSource, /post-crossbar-rebound-highlight/);
  assert.match(gameScriptSource, /rolling-court-dust-skid-flecks/);
  assert.match(gameScriptSource, /directional-glove-save-afterimage/);
  assert.match(gameScriptSource, /feedback-impact-ring/);
  assert.match(gameScriptSource, /feedback-ground-skid/);
  assert.match(gameScriptSource, /feedback-court-dust-fleck/);
  assert.match(gameScriptSource, /event-weighted-camera-impulse/);
  assert.doesNotMatch(gameScriptSource, /feedback-turf-fleck/);
  assert.doesNotMatch(gameScriptSource, /rolling-turf-contact-flecks/);
  assert.match(gameScriptSource, /feedback-save-spark/);
  assert.match(gameScriptSource, /feedback-save-afterimage/);
  assert.match(gameScriptSource, /feedback-net-ripple-line/);
  assert.match(gameScriptSource, /feedback-net-pocket-deformation/);
  assert.match(gameScriptSource, /feedback-net-cord-tension-shimmer/);
  assert.match(gameScriptSource, /feedback-frame-rebound-highlight/);
  assert.match(gameScriptSource, /feedback-goal-wave/);
  assert.match(gameScriptSource, /feedback-streak-pulse/);
  assert.match(gameScriptSource, /keeper-event-feedback-orchestrator/);
  assert.doesNotMatch(gameScriptSource, /field-foreground-blade-cluster/);
  assert.doesNotMatch(gameScriptSource, /instanced-turf-and-layered-material-kit/);
  assert.doesNotMatch(gameScriptSource, /field-instanced-turf-blades-/);
  assert.doesNotMatch(gameScriptSource, /field-turf(?=["'])/);
  assert.doesNotMatch(gameScriptSource, /field-turf-color-variation-patch/);
  assert.doesNotMatch(gameScriptSource, /field-mowing-stripe/);
  assert.doesNotMatch(gameScriptSource, /field-surface-panel/);
  assert.doesNotMatch(gameScriptSource, /field-depth-band/);
  assert.doesNotMatch(gameScriptSource, /field-turf-maintenance-brush/);
  assert.doesNotMatch(gameScriptSource, /standard-football-pitch/);
  assert.doesNotMatch(gameScriptSource, /field-standard-/);
  assert.doesNotMatch(gameScriptSource, /field-penalty-spot/);
  assert.doesNotMatch(gameScriptSource, /field-touchline-shadow/);
  assert.match(gameScriptSource, /micro-speckled-polymer-court-no-grass/);
  assert.match(gameScriptSource, /plain-field-no-grass-clutter/);
  assert.match(gameScriptSource, /procedural-pbr-academy-court-kit/);
  assert.doesNotMatch(gameScriptSource, /clean-non-grass-training-floor-depth-shadows/);
  assert.doesNotMatch(gameScriptSource, /clean-training-floor-no-grass-clutter/);
  assert.doesNotMatch(gameScriptSource, /clean-field-no-grass-clutter/);
  assert.doesNotMatch(gameScriptSource, /#28b856|#35c961|#22b953|#8fd64f|#73c941/i);
  assert.doesNotMatch(gameScriptSource, /field-edge-tuft-cluster/);
  assert.doesNotMatch(gameScriptSource, /field-goalmouth-wear/);
  assert.doesNotMatch(gameScriptSource, /field-floor-scuff/);
  assert.doesNotMatch(gameScriptSource, /field-shot-lane-compression/);
  assert.doesNotMatch(gameScriptSource, /field-keeper-stance-scuff/);
  assert.doesNotMatch(gameScriptSource, /field-boot-scuff/);
  assert.doesNotMatch(gameScriptSource, /field-line-chalk-dust/);
  // The old photo terrace and Poly Haven textures are no longer shipped.
  await assert.rejects(stat(new URL("./environment/floodlit-terrace.webp", gameScriptPath)));
  assert.doesNotMatch(gameScriptSource, /floodlit-terrace\.webp/);
  assert.doesNotMatch(gameScriptSource, /stadium-crowd-row/);
  assert.match(gameScriptSource, /stadium-scoreboard/);
  assert.doesNotMatch(gameScriptSource, /launcher-protective-roll-frame/);
  assert.match(gameScriptSource, /professional-freestanding-training-goal-kit/);
  assert.match(gameScriptSource, /integrated-white-tube-return-frame/);
  assert.match(gameScriptSource, /integrated-white-return-frame/);
  assert.doesNotMatch(gameScriptSource, /goal-net-support-post/);
  assert.doesNotMatch(gameScriptSource, /goal-net-support-cable/);
  assert.doesNotMatch(gameScriptSource, /goal-net-ground-rope/);
  assert.match(gameScriptSource, /slim-white-portable-goal-frame/);
  assert.match(gameScriptSource, /clean-training-ground-goal-equipment/);
  assert.doesNotMatch(gameScriptSource, /goal-net-cage-seam/);
  assert.match(gameScriptSource, /goal-frame-return-/);
  assert.doesNotMatch(gameScriptSource, /goal-frame-corner-collar/);
  assert.doesNotMatch(gameScriptSource, /goal-frame-ground-foot-pad/);
  assert.doesNotMatch(gameScriptSource, /goal-net-tie-strap/);
  assert.doesNotMatch(gameScriptSource, /goal-depth-hinge-bracket/);
  assert.doesNotMatch(gameScriptSource, /goal-frame-fastener-bolt/);
  assert.doesNotMatch(gameScriptSource, /goal-frame-crossbar-sleeve/);
  assert.doesNotMatch(gameScriptSource, /goal-brand-trim/);
  assert.doesNotMatch(gameScriptSource, /goal-net-rope-tensioner/);
  assert.doesNotMatch(gameScriptSource, /goal-frame-ground-shadow-pad/);
  assert.match(gameScriptSource, /procedural-real-match-net-alpha-texture/);
  assert.match(gameScriptSource, /continuous-ball-priority-pocket-shell/);
  assert.match(gameScriptSource, /goal-net-continuous-pocket-shell/);
  assert.match(gameScriptSource, /professional-square-120mm-knotted-net/);
  assert.match(gameScriptSource, /ball-priority-continuous-center/);
  assert.match(gameScriptSource, /four-edge-tensioned-center-pocket/);
  assert.match(gameScriptSource, /single-shell-mobile-net-budget/);
  assert.match(gameScriptSource, /reactive-woven-net-detail-kit/);
  assert.match(gameScriptSource, /reactive-woven-net-recoil/);
  assert.match(gameScriptSource, /feedback-dynamic-net-detail-recoil/);
  assert.match(gameScriptSource, /integrated-frame-bound-net/);
  assert.match(gameScriptSource, /naturally-sagged-square-training-net/);
  assert.doesNotMatch(gameScriptSource, /goal-net-bottom-weight/);
  assert.doesNotMatch(gameScriptSource, /goal-frame-net-clip/);
  assert.match(gameScriptSource, /stitched-padded-match-glove/);
  assert.match(gameScriptSource, /pbr-latex-textile-match-glove-materials/);
  assert.match(gameScriptSource, /procedural-latex-micrograin-glove-texture/);
  assert.match(gameScriptSource, /procedural-woven-cuff-glove-texture/);
  assert.match(gameScriptSource, /subtle-match-use-glove-wear/);
  assert.match(gameScriptSource, /glove-latex-wear-scuff/);
  assert.match(gameScriptSource, /glove-moulded-backhand-yoke/);
  assert.match(gameScriptSource, /glove-latex-edge-rolled-seam/);
  assert.match(gameScriptSource, /latex-ridge-and-stitched-fingerback/);
  assert.match(gameScriptSource, /glove-fingerback-protection-ridge/);
  assert.match(gameScriptSource, /glove-latex-grip-ridge/);
  assert.match(gameScriptSource, /glove-stitch-bead/);
  assert.doesNotMatch(gameScriptSource, /pbr-painted-metal-rubber-launcher-materials/);
  assert.doesNotMatch(gameScriptSource, /three-decalgeometry-launcher-label-wear-kit/);
  assert.doesNotMatch(gameScriptSource, /procedural-painted-metal-launcher-texture/);
  assert.doesNotMatch(gameScriptSource, /procedural-gunmetal-launcher-texture/);
  assert.doesNotMatch(gameScriptSource, /procedural-rubber-tire-launcher-texture/);
  assert.doesNotMatch(gameScriptSource, /launcher-decal-/);
  assert.doesNotMatch(gameScriptSource, /three\/addons\/geometries\/DecalGeometry/);
  assert.match(gameScriptSource, /glove-ball-contact-pressure-kit/);
  assert.match(gameScriptSource, /feedback-save-pressure-arc/);
  assert.match(gameScriptSource, /close-contact-glove-ball-shockwave/);
  assert.match(gameScriptSource, /feedback-save-contact-shockwave/);
  assert.match(gameScriptSource, /localized-glove-palm-deformation/);
  assert.match(gameScriptSource, /feedback-glove-contact-dimple/);
  assert.match(gameScriptSource, /feedback-glove-latex-rebound-highlight/);
  assert.match(gameScriptSource, /feedback-glove-palm-crease/);
  assert.match(gameScriptSource, /glove-vent-perforation/);
  assert.match(gameScriptSource, /stitched-classic-match-ball/);
  assert.match(gameScriptSource, /micro-scuffs-valve-and-panel-depth/);
  assert.match(gameScriptSource, /painted-rubber-air-valve/);
  assert.match(gameScriptSource, /matchday-audio-event-layer/);
  assert.match(gameScriptSource, /clean-save-audio-cue/);
  assert.match(gameScriptSource, /frame-rattle-audio-cue/);
  assert.match(gameScriptSource, /goal-net-audio-cue/);
  assert.match(gameScriptSource, /court-skid-audio-cue/);
  assert.doesNotMatch(gameScriptSource, /turf-skid-audio-cue/);
  assert.match(gameScriptSource, /vibrate/);
  assert.match(gameScriptSource, /save-streak-audio-cue/);
  assert.match(gameScriptSource, /danger-goal-audio-cue/);
  assert.match(gameScriptSource, /round-end-audio-cue/);
  assert.match(gameScriptSource, /round-result-summary/);
  assert.match(gameScriptSource, /round-result-performance-tags/);
  assert.doesNotMatch(gameScriptSource, /animated-launch-bay-with-ball-feed/);
  assert.doesNotMatch(gameScriptSource, /indexed-rotary-ball-feed-servo/);
  assert.doesNotMatch(gameScriptSource, /launcher-feed-carousel/);
  assert.doesNotMatch(gameScriptSource, /launcher-feed-servo-arm/);
  assert.doesNotMatch(gameScriptSource, /launcher-feed-guide-chute/);
  assert.doesNotMatch(gameScriptSource, /hydraulic-recoil-aiming-cradle/);
  assert.doesNotMatch(gameScriptSource, /launcher-recoil-sled/);
  assert.doesNotMatch(gameScriptSource, /launcher-hydraulic-piston/);
  assert.doesNotMatch(gameScriptSource, /launcher-muzzle-flash/);
  assert.match(gameScriptSource, /match-hud-flow-polish/);
  assert.match(gameScriptSource, /match-state-scorebug-skin/);
  assert.match(gameScriptSource, /match-pressure-hud/);
  assert.match(gameScriptSource, /live-match-control-rail/);
  assert.match(gameScriptSource, /bottomControls/);
  assert.match(gameScriptSource, /broadcast-event-feedback-presentation/);
  assert.match(gameScriptSource, /camera-attached-broadcast-presentation-layer/);
  assert.match(gameScriptSource, /three-camera-transparent-overlay-kit/);
  assert.match(gameScriptSource, /presentation-screen-wash/);
  assert.match(gameScriptSource, /presentation-vignette/);
  assert.match(gameScriptSource, /presentation-event-focus-ring/);
  assert.match(gameScriptSource, /three-effectcomposer-unreal-bloom-event-pipeline/);
  assert.match(gameScriptSource, /three-official-postprocessing-addons/);
  assert.match(gameScriptSource, /postprocessingSystem/);
  assert.match(gameScriptSource, /postprocessingBloom/);
  assert.match(gameScriptSource, /single-match-event-feedback-layer/);
  assert.match(gameStyleSource, /broadcast-control-rail-hud/);
  assert.match(gameStyleSource, /match-state-scorebug-skin/);
  assert.match(gameStyleSource, /broadcast-scorebug\.is-save-tone/);
  assert.match(gameStyleSource, /broadcast-scorebug\.is-streak-tone/);
  assert.match(gameStyleSource, /broadcast-scorebug\.is-goal-tone/);
  assert.match(gameStyleSource, /broadcast-scorebug\.is-danger-tone/);
  assert.match(gameStyleSource, /broadcast-scorebug\.is-pressure-tone/);
  assert.match(gameStyleSource, /live-match-control-rail/);
  assert.match(gameStyleSource, /bottom-controls\[data-control-mode=live\]/);
  assert.match(gameStyleSource, /bottom-controls\.is-live-compact/);
  assert.match(gameStyleSource, /single-match-event-feedback-layer/);
  assert.match(gameStyleSource, /match-mobile-corner-controls/);
  assert.match(gameStyleSource, /game-hud:{1,2}before/);
  assert.match(gameStyleSource, /bottom-controls:{1,2}before/);
  assert.match(gameScriptSource, /forceFrame/);
  assert.match(gameScriptSource, /frameFlashColor/);
  assert.match(gameScriptSource, /\/tools\/goalkeeper-landscape\/audio\/mixkit-soccer-ball-kick-2099\.wav/);
  assert.doesNotMatch(gameScriptSource, /url:\s*"\/audio\//);
  assert.doesNotMatch(gameScriptSource, /arcade/);
  assert.doesNotMatch(gameScriptSource, /compositionPreset/);
  // Penalty takers, broadcast replays, direction + power shooting and the stadium.
  assert.match(gameScriptSource, /away-shooter/);
  assert.match(gameScriptSource, /ai-keeper/);
  assert.match(gameScriptSource, /shot-direction-arrow/);
  assert.match(gameScriptSource, /shot-power-button/);
  assert.match(gameScriptSource, /replay-overlay/);
  assert.match(gameScriptSource, /taker-cam-frame/);
  assert.match(gameScriptSource, /matchday-stadium/);
  assert.match(gameScriptSource, /stadium-crowd/);
  assert.match(gameStyleSource, /\.shot-controls/);
  assert.match(gameStyleSource, /\.replay-letterbox/);
  assert.ok(gameScript.size > 1024, "game script should be copied from the Vite dist output");
  assert.ok(gameStyles.size > 1024, "game styles should be copied from the Vite dist output");
  assert.ok(gameWasm.size > 1024, "Rapier wasm should be available to the game runtime");
});

test("goalkeeper landscape lab is a hidden internal workbench route", async () => {
  const labPage = await readFile(
    new URL("../src/app/tools/goalkeeper-landscape-lab/page.tsx", import.meta.url),
    "utf8"
  );
  const labReplay = await readFile(
    new URL("../src/app/tools/goalkeeper-landscape-lab/LowRollingBallReplay.tsx", import.meta.url),
    "utf8"
  );
  const labApi = await readFile(
    new URL("../src/app/api/tools/goalkeeper-landscape-lab/low-rolling-ball/route.ts", import.meta.url),
    "utf8"
  );

  assert.doesNotMatch(labPage, /redirect\(/);
  assert.match(labPage, /Goalkeeper Landscape Lab/);
  assert.match(labPage, /Physics Lab/);
  assert.match(labPage, /Asset Lab/);
  assert.match(labPage, /低平滚动球/);
  assert.match(labPage, /中路抱球/);
  assert.match(labPage, /侧身拨挡/);
  assert.match(labPage, /上升掌托/);
  assert.match(labPage, /擦碰漏防/);
  assert.match(labPage, /Khronos glTF Sample Assets/);
  assert.match(labPage, /Kenney official assets/);
  assert.match(labPage, /license/);
  assert.match(labPage, /performance/);
  assert.match(labPage, /prefetch=\{false\}/);
  assert.match(labPage, /LowRollingBallReplay/);
  assert.match(labReplay, /"use client"/);
  assert.match(labReplay, /\/api\/tools\/goalkeeper-landscape-lab\/low-rolling-ball/);
  assert.match(labReplay, /data-live-telemetry/);
  assert.match(labReplay, /Replay selected scenario/);
  assert.match(labApi, /runLowRollingBallLabScenario/);
  assert.match(labApi, /NextResponse\.json/);
  const labDependencies = JSON.parse(packageJson).dependencies;
  for (const dependency of ["@dimforge/rapier3d-compat", "three"]) {
    assert.ok(labDependencies[dependency], `The deployed lab API imports ${dependency} from the root install`);
  }
  assert.doesNotMatch(sitemap, /goalkeeper-landscape-lab/);
  assert.doesNotMatch(thinkingLabContent, /goalkeeper-landscape-lab/);
  assert.doesNotMatch(thinkingClient, /goalkeeper-landscape-lab/);
  assert.doesNotMatch(clientShell, /goalkeeper-landscape-lab/);
  assert.doesNotMatch(navigation, /goalkeeper-landscape-lab/);
});
