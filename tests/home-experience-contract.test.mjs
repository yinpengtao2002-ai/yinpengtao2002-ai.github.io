import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readStylesheet } from "./helpers/site-stylesheets.mjs";
import { getDisplayCategory, resolveThinkingLabView } from "../src/lib/data/thinkingLabView.ts";

const hero = await readFile(new URL("../src/components/home/CapabilityHero.tsx", import.meta.url), "utf8");
const homePage = await readFile(new URL("../src/app/page.tsx", import.meta.url), "utf8");
const heroModelStage = await readFile(new URL("../src/components/home/HeroModelStage.tsx", import.meta.url), "utf8").catch(() => "");
const thinkingSection = await readFile(new URL("../src/components/home/HomeThinkingSection.tsx", import.meta.url), "utf8");
const thinkingLab = await readFile(new URL("../src/components/thinking/ThinkingLabIndex.tsx", import.meta.url), "utf8");
const thinkingLabContent = await readFile(new URL("../src/lib/data/thinkingLabContent.ts", import.meta.url), "utf8");
const contactSection = await readFile(new URL("../src/components/home/HomeContactSection.tsx", import.meta.url), "utf8");
const siteConfigSource = await readFile(new URL("../src/lib/config/site.ts", import.meta.url), "utf8");
const globalStyles = await readStylesheet("globals");
const homeStyles = await readStylesheet("home");
// What the home route loads, in cascade order: globals.css, then home.css.
const homeRouteStyles = `${globalStyles}\n${homeStyles}`;
const viewportHook = await readFile(new URL("../src/lib/useLowMotionMode.ts", import.meta.url), "utf8");

const publicHomeCopy = [hero, thinkingSection, thinkingLab].join("\n");

function cssRule(selector, css = homeStyles, startAt = 0) {
  const selectorIndex = css.indexOf(selector, startAt);
  assert.notEqual(selectorIndex, -1, `Missing CSS selector: ${selector}`);
  const ruleStart = css.indexOf("{", selectorIndex);
  const ruleEnd = css.indexOf("}", ruleStart);
  return css.slice(selectorIndex, ruleEnd + 1);
}

function mobileCssRule(selector) {
  const mediaIndex = homeStyles.indexOf("@media (max-width: 768px)");
  assert.notEqual(mediaIndex, -1, "Missing mobile media block");
  return cssRule(selector, homeStyles, mediaIndex);
}

function rootHexToken(tokenName) {
  const tokenPattern = new RegExp(`${tokenName}:\\s*(#[0-9a-fA-F]{6})`);
  const match = globalStyles.match(tokenPattern);
  assert.ok(match, `Missing root color token: ${tokenName}`);
  return match[1];
}

function relativeLuminance(hexColor) {
  const rgb = hexColor
    .slice(1)
    .match(/../g)
    .map((channel) => {
      const value = Number.parseInt(channel, 16) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });

  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function contrastRatio(foreground, background) {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

test("global muted text color meets AA contrast on warm and card backgrounds", () => {
  const muted = rootHexToken("--muted");
  assert.ok(contrastRatio(muted, rootHexToken("--background")) >= 4.5);
  assert.ok(contrastRatio(muted, rootHexToken("--card")) >= 4.5);
});

test("home hero does not split AI workflow and thinking judgment into separate proof cards", () => {
  assert.doesNotMatch(hero, /title:\s*"AI 工作流"/);
  assert.doesNotMatch(hero, /title:\s*"思考判断"/);
  assert.doesNotMatch(hero, /title:\s*"业务理解"/);
  assert.doesNotMatch(hero, /title:\s*"方法沉淀"/);
  assert.match(hero, /HeroModelStage/);
});

test("home page has an explicit continue cue for below-the-fold content", () => {
  assert.match(hero, /浏览更多/);
  assert.match(hero, /查看完整模型库/);
  assert.match(hero, /精选 4 个 · 共 \{financeModels\.length\} 个模型/);
  assert.doesNotMatch(hero, /下一屏 · 财务模型/);
  assert.match(hero, /#thinking/);
  assert.match(hero, /handleBrowseMore/);
  assert.match(hero, /getBoundingClientRect\(\)\.top \+ window\.scrollY/);
  assert.match(hero, /window\.scrollTo\(\{/);
  assert.match(hero, /behavior:\s*prefersReducedMotion \? "auto" : "smooth"/);
  assert.doesNotMatch(hero, /target\.scrollIntoView/);
  assert.match(hero, /href="\/finance" className="home-model-library-entry"/);
  assert.doesNotMatch(hero, /href="#finance" className="home-model-library-entry"/);
  assert.doesNotMatch(hero, /href="\/finance" className="home-hero-continue"/);
  assert.match(hero, /href="#thinking" className="home-hero-continue" onClick=\{handleBrowseMore\}/);
  assert.match(hero, /home-hero-continue/);
  assert.match(hero, /home-hero-continue-row/);
  assert.doesNotMatch(hero, /home-secondary-action/);
  assert.match(homeStyles, /\.home-hero-continue\s*\{[^}]*position:\s*relative/s);
  assert.match(cssRule(".home-hero-continue {"), /background:\s*linear-gradient\(135deg/s);
  assert.match(cssRule(".home-hero-continue {"), /backdrop-filter:\s*blur\(16px\)/);
  assert.match(cssRule(".home-hero-continue {"), /inset 0 1px 0/s);
  assert.match(cssRule(".home-hero-continue {"), /letter-spacing:\s*0/);
  assert.match(cssRule(".home-hero-continue {"), /overflow:\s*hidden/);
  assert.doesNotMatch(hero, /home-hero-continue-runner/);
  assert.doesNotMatch(homeRouteStyles, /offset-path:\s*inset/);
  assert.doesNotMatch(homeRouteStyles, /@keyframes\s+homeContinueRunner/);
  assert.match(homeStyles, /\.home-hero-continue::before\s*\{[^}]*animation:\s*homeContinueSheen/s);
  assert.match(homeStyles, /\.home-hero-continue::before\s*\{[^}]*transform:\s*translateX\(-115%\)/s);
  assert.doesNotMatch(homeRouteStyles, /\.home-hero-continue::before\s*\{[^}]*animation:\s*homeContinueRing/s);
  assert.doesNotMatch(homeRouteStyles, /\.home-hero-continue::before\s*\{[^}]*mask-composite:\s*exclude/s);
  assert.match(cssRule(".home-hero-continue::after"), /linear-gradient\(180deg/s);
  assert.match(cssRule(".home-hero-continue svg {"), /animation:\s*homeContinueArrow/s);
  assert.match(cssRule(".home-hero-continue:hover svg {"), /transform:\s*translateY\(1px\)/);
  assert.match(homeStyles, /@keyframes\s+homeContinueSheen/);
  assert.match(homeStyles, /@keyframes\s+homeContinueArrow/);
});

test("home page removes the duplicate finance section and links to the real finance page", () => {
  assert.doesNotMatch(homePage, /HomeFinanceSection/);
  assert.match(homePage, /<CapabilityHero \/>/);
  assert.match(homePage, /<HomeThinkingSection \/>/);
  assert.match(homePage, /<HomeContactSection \/>/);
  assert.match(hero, /href="\/finance" className="home-model-library-entry"/);
  assert.doesNotMatch(hero, /document\.getElementById\("finance"\)/);
});

test("home hero returns to a split Lucas plus product-stage layout", () => {
  assert.match(hero, /home-hero-split/);
  assert.match(hero, /home-hero-left/);
  assert.match(hero, /home-hero-right/);
  assert.match(hero, /home-hero-right-stack/);
  assert.match(hero, /home-hero-copy-card/);
  assert.match(hero, /home-hero-capability-trail/);
  assert.match(hero, /经营问题[\s\S]*财务模型[\s\S]*可视化分析[\s\S]*分析判断[\s\S]*业务结论/);
  assert.doesNotMatch(hero, /把经营问题，变成可计算的判断/);
  assert.doesNotMatch(hero, /<span className="home-headline-mark">从问题进入模型<\/span>/);
  assert.match(hero, /Lucas<br \/>Yin/);
  assert.match(hero, /Lucas Yin · 财务 BP/);
  assert.doesNotMatch(hero, /殷鹏焘/);
  assert.match(hero, /用模型穿透业务，用工具精简判断/);
  assert.doesNotMatch(hero, /用模型理解业务，用工具沉淀判断/);
  assert.match(hero, /这里收录我持续打磨的财务模型、分析方法和 AI 实践。/);
  assert.doesNotMatch(hero, /从经营问题到模型、判断和图表/);
  assert.doesNotMatch(hero, /我们需要的是对技术有极致热情的人/);
  assert.match(hero, /gradient-text/);
  assert.match(cssRule(".home-hero-path-row"), /flex-wrap:\s*nowrap/);
  assert.match(mobileCssRule(".home-hero-path-row"), /flex-wrap:\s*nowrap/);
  assert.match(mobileCssRule(".home-hero-path-row"), /gap:\s*3px/);
  assert.match(cssRule(".home-hero-path-step"), /flex:\s*0 0 auto/);
  assert.match(cssRule(".home-hero-path-step"), /white-space:\s*nowrap/);
  assert.match(mobileCssRule(".home-hero-path-step"), /font-size:\s*9\.5px/);
  assert.match(mobileCssRule(".home-hero-path-step"), /padding-inline:\s*5px/);
  assert.match(cssRule(".home-model-library-entry"), /animation:\s*homeModelLibraryGlow/);
  assert.match(cssRule(".home-model-library-entry::after"), /animation:\s*homeModelLibraryDot/);
  assert.match(homeStyles, /@keyframes\s+homeModelLibraryGlow/);
  assert.match(homeStyles, /@keyframes\s+homeModelLibraryDot/);
  assert.doesNotMatch(hero, /home-identity-panel/);
  assert.doesNotMatch(hero, /home-hero-center/);
});

test("home hero split layout has concrete responsive styling", () => {
  assert.match(homeStyles, /\.home-hero-split\s*\{/);
  assert.match(homeStyles, /grid-template-columns:\s*minmax\(420px,\s*0\.84fr\)\s*minmax\(560px,\s*1\.16fr\)/);
  assert.match(homeStyles, /gap:\s*clamp\(2rem,\s*4vw,\s*4\.25rem\)/);
  assert.match(homeStyles, /\.home-hero-left\s*\{/);
  assert.match(homeStyles, /text-align:\s*left/);
  assert.match(homeStyles, /\.home-hero-right-stack\s*\{/);
  assert.match(homeStyles, /\.home-hero-slogan\s*\{/);
  assert.doesNotMatch(homeRouteStyles, /\.home-hero-center\s*\{/);
  assert.doesNotMatch(homeRouteStyles, /\.home-hero-product-shell\s*\{/);
});

test("home hero desktop intro shifts Lucas left as the right panel enters", () => {
  assert.match(hero, /leftInitial/);
  assert.match(hero, /rightInitial/);
  assert.match(hero, /x: "min\(430px, 32vw\)"/);
  assert.match(hero, /x: "min\(110px, 8vw\)"/);
  assert.doesNotMatch(hero, /x: "32vw"/);
  assert.doesNotMatch(hero, /x: "8vw"/);
  assert.match(hero, /centerHoldDelay = isMobileLike \? 0\.95 : 1/);
  assert.match(hero, /delay: centerHoldDelay/);
  assert.match(hero, /delay: centerHoldDelay \+ 0\.12/);
  assert.match(hero, /lowMotion/);
});

test("home hero mobile intro moves Lucas upward before revealing the product stage", () => {
  assert.match(hero, /isMobileLike/);
  assert.match(hero, /prefersReducedMotion/);
  assert.match(hero, /y: "20svh"/);
  assert.match(hero, /key=\{`hero-left-\$\{isMobileLike \? "mobile" : "desktop"\}`\}/);
  const mobileSlogan = mobileCssRule(".home-hero-slogan");
  const mobileLede = mobileCssRule(".home-hero-lede");
  assert.doesNotMatch(mobileSlogan, /display:\s*none/);
  assert.match(mobileSlogan, /font-size:\s*clamp/);
  assert.doesNotMatch(mobileLede, /display:\s*none/);
  assert.match(mobileLede, /-webkit-line-clamp:\s*2/);
  assert.match(mobileCssRule(".home-hero-copy-card"), /display:\s*block/);
  assert.match(homeStyles, /@media\s*\(max-width:\s*768px\)[\s\S]*\.home-hero-stage-shell\s*\{[\s\S]*display:\s*grid/s);
}
);

test("viewport profile and hero animation avoid mobile hydration drift", () => {
  assert.match(viewportHook, /useState\(false\)/);
  assert.match(viewportHook, /TOUCH_OR_MOBILE_QUERY/);
  assert.match(viewportHook, /matchMedia\(TOUCH_OR_MOBILE_QUERY\)/);
  assert.match(hero, /const heroAnimate = \{ opacity: 1, x: 0, y: 0 \}/);
});

test("home hero left side keeps identity focused without duplicated cards or buttons", () => {
  assert.match(hero, /home-hero-eyebrow/);
  assert.match(hero, /home-hero-lede/);
  assert.match(hero, /用模型穿透业务，用工具精简判断/);
  assert.doesNotMatch(hero, /用模型理解业务，用工具沉淀判断/);
  assert.match(hero, /财务模型、分析方法和 AI 实践。/);
  assert.doesNotMatch(hero, /我们需要的是对技术有极致热情的人，而不是习惯用经验找答案的人/);
  assert.doesNotMatch(hero, /从业务问题出发，持续打磨经营分析、财务模型与 AI 工作流/);
  assert.doesNotMatch(hero, /我把真实经营分析中的预算、单车、趋势和利润问题/);
  assert.doesNotMatch(hero, /home-hero-proof-list/);
  assert.doesNotMatch(hero, /home-hero-actions/);
  assert.match(hero, /home-hero-right-stack/);
  assert.match(hero, /HeroModelStage/);
  assert.doesNotMatch(hero, /home-hero-question-strip/);
  assert.doesNotMatch(hero, /我还是职场新人/);
});

test("home hero uses an interactive model stage instead of a static question grid", () => {
  assert.match(hero, /HeroModelStage/);
  assert.doesNotMatch(hero, /ProductStageVisual/);
  assert.match(heroModelStage, /HERO_MODEL_STAGES/);
  assert.match(heroModelStage, /useState/);
  assert.match(heroModelStage, /useEffect/);
  assert.match(heroModelStage, /useRef/);
  assert.match(heroModelStage, /SWIPE_THRESHOLD/);
  assert.match(heroModelStage, /\(index \+ direction \+ HERO_MODEL_STAGES\.length\) % HERO_MODEL_STAGES\.length/);
  assert.match(heroModelStage, /requestIdleCallback/);
  assert.match(heroModelStage, /home-hero-stage-preloader/);
  assert.match(heroModelStage, /markStageImageLoaded/);
  assert.match(heroModelStage, /home-hero-stage-skeleton/);
  assert.match(heroModelStage, /home-hero-stage-skeleton-window/);
  assert.match(heroModelStage, /is-loaded/);
  assert.match(heroModelStage, /onTouchStart/);
  assert.match(heroModelStage, /onTouchMove/);
  assert.match(heroModelStage, /onTouchEnd/);
  assert.match(heroModelStage, /home-hero-stage-dots/);
  assert.match(heroModelStage, /home-hero-stage-dot/);
  assert.match(heroModelStage, /当前模型轮播位置/);
  assert.doesNotMatch(heroModelStage, /左右滑动切换/);
  assert.match(heroModelStage, /onMouseEnter/);
  assert.match(heroModelStage, /onFocus/);
  assert.match(heroModelStage, /home-hero-stage-shell/);
  assert.match(heroModelStage, /home-hero-stage-panel/);
  assert.match(heroModelStage, /home-hero-stage-preview/);
  assert.match(heroModelStage, /home-hero-stage-picker/);
  assert.match(heroModelStage, /home-hero-stage-tab/);
  assert.doesNotMatch(heroModelStage, /home-hero-stage-kicker/);
  assert.match(heroModelStage, /home-hero-stage-tab-model/);
  assert.match(heroModelStage, /<strong>\{stage\.question\}<\/strong>[\s\S]*<span className="home-hero-stage-tab-model">\{stage\.title\}<\/span>/);
  const stageTabRule = cssRule(".home-hero-stage-tab {");
  const stageTabModelRule = cssRule(".home-hero-stage-tab-model {");
  assert.match(stageTabRule, /align-content:\s*center/);
  assert.match(stageTabModelRule, /font-weight:\s*600/);
  assert.match(stageTabModelRule, /font-size:\s*10px/);
  assert.doesNotMatch(stageTabModelRule, /font-weight:\s*800/);
  assert.doesNotMatch(heroModelStage, /label:\s*"/);
  assert.doesNotMatch(heroModelStage, /单车归因|预算复盘|趋势监控|利润模拟/);
  assert.match(heroModelStage, /选择一个经营问题，进入对应模型/);
  assert.match(heroModelStage, /href=\{stage\.href\}/);
  assert.match(heroModelStage, /aria-current=\{isActive \? "true" : undefined\}/);
  assert.match(heroModelStage, /onClick=\{\(\) => setActiveIndex\(index\)\}/);
  assert.doesNotMatch(heroModelStage, /aria-pressed=\{isActive\}/);
  assert.match(heroModelStage, /进入这个模型/);
  assert.match(heroModelStage, /单车为什么变了/);
  assert.match(heroModelStage, /预算偏在哪里/);
  assert.match(heroModelStage, /趋势哪里异常/);
  assert.match(heroModelStage, /让 AI 直接分析/);
  assert.match(heroModelStage, /财务分析 AI 助手/);
  assert.match(heroModelStage, /\/finance\/finance-ai-assistant/);
  assert.match(heroModelStage, /finance-ai-assistant-preview\.webp/);
  assert.doesNotMatch(heroModelStage, /哪个变量最影响利润/);
  assert.doesNotMatch(heroModelStage, /\/finance\/sensitivity-analysis/);
  assert.doesNotMatch(heroModelStage, /校对模型口径/);
  assert.doesNotMatch(heroModelStage, /home-hero-stage-glass/);
  const mobileStageNote = mobileCssRule(".home-hero-stage-float-note");
  assert.match(mobileStageNote, /display:\s*block/);
  assert.doesNotMatch(mobileStageNote, /display:\s*none/);
  assert.match(homeStyles, /\.home-hero-stage-shell\s*\{/);
  assert.match(homeStyles, /\.home-hero-stage-panel\s*\{/);
  assert.match(homeStyles, /\.home-hero-stage-preview\s*\{/);
  assert.match(homeStyles, /\.home-hero-stage-skeleton\s*\{/);
  assert.match(homeStyles, /\.home-hero-stage-skeleton-window\s*\{/);
  assert.match(homeStyles, /\.home-hero-stage-image\.is-loaded\s*\{/);
  assert.match(homeStyles, /\.home-hero-stage-preloader\s*\{/);
  assert.match(homeStyles, /\.home-hero-stage-tab\s*\{/);
  assert.match(homeStyles, /@keyframes\s+homeHeroStageIn/);
  assert.doesNotMatch(homeRouteStyles, /\.home-hero-stage-glass/);
  assert.doesNotMatch(homeRouteStyles, /@keyframes\s+homeHeroStageFloat/);
  assert.doesNotMatch(hero, /ArtifactCard/);
  assert.doesNotMatch(hero, /CodeArtifact/);
  assert.doesNotMatch(hero, /ChartArtifact/);
  assert.doesNotMatch(hero, /ImageArtifact/);
});

test("home hero arranges floating mini widgets around the Lucas identity", () => {
  assert.match(hero, /home-hero-floating-widgets/);
  assert.match(hero, /home-mini-widget/);
  assert.match(hero, /home-mini-widget-bars/);
  assert.doesNotMatch(hero, /home-mini-widget-dots/);
  assert.doesNotMatch(hero, /home-mini-widget-status/);
  const widgetClassMatches = hero.match(/className="home-mini-widget /g) ?? [];
  assert.equal(widgetClassMatches.length, 2);
  const leftStart = hero.indexOf('className="home-hero-left"');
  const leftEnd = hero.indexOf("</motion.div>", leftStart);
  const leftMarkup = hero.slice(leftStart, leftEnd);
  const rightStart = hero.indexOf('className="home-hero-right"');
  const rightEnd = hero.indexOf("</motion.div>", rightStart);
  const rightMarkup = hero.slice(rightStart, rightEnd);
  assert.match(leftMarkup, /FloatingMiniWidgets/);
  assert.match(hero, /function FloatingMiniWidgets/);
  assert.doesNotMatch(rightMarkup, /home-hero-floating-widgets/);
  assert.match(homeStyles, /\.home-hero-floating-widgets\s*\{/);
  assert.match(homeStyles, /\.home-mini-widget\s*\{/);
  assert.match(homeStyles, /pointer-events:\s*none/);
  assert.match(homeStyles, /position:\s*absolute/);
  assert.match(homeStyles, /\.home-hero-floating-widgets\s*\{[^}]*inset:\s*0/s);
  assert.match(homeStyles, /\.home-hero-floating-widgets\s*\{[^}]*z-index:\s*3/s);
  assert.match(homeStyles, /\.home-hero-left\s*\{[^}]*position:\s*relative/s);
  assert.match(homeStyles, /\.home-hero-left\s*>\s*:not\(\.home-hero-floating-widgets\)\s*\{/);
  assert.match(homeStyles, /\.home-mini-widget-window\s*\{[^}]*top:\s*clamp\(-76px,\s*-8vh,\s*-48px\)[^}]*left:\s*clamp\(4px,\s*2\.4vw,\s*34px\)/s);
  assert.match(homeStyles, /\.home-mini-widget-bars\s*\{[^}]*bottom:\s*clamp\(-62px,\s*-6vh,\s*-36px\)[^}]*right:\s*clamp\(14px,\s*3vw,\s*48px\)/s);
  assert.doesNotMatch(homeRouteStyles, /\.home-mini-widget-window\s*\{[^}]*right:/s);
  assert.match(homeStyles, /@media\s*\(max-width:\s*1180px\)\s*and\s*\(min-width:\s*769px\)[\s\S]*\.home-hero-floating-widgets\s*\{[\s\S]*display:\s*none/s);
  assert.match(mobileCssRule(".home-hero-floating-widgets"), /display:\s*none/);
  assert.match(homeStyles, /@keyframes\s+home-widget-float/);
  assert.match(homeStyles, /animation:\s*home-widget-float/);
  assert.match(homeStyles, /@keyframes\s+home-bar-breathe/);
});

test("home mobile hero keeps the finance CTA card as a compact section", () => {
  assert.match(hero, /home-hero-copy-card/);
  assert.match(hero, /查看完整模型库/);
  assert.match(hero, /home-model-library-entry/);
  assert.match(hero, /HeroModelStage/);
  const mobileCopyCard = mobileCssRule(".home-hero-copy-card");
  assert.doesNotMatch(mobileCopyCard, /display:\s*none/);
  assert.match(mobileCopyCard, /display:\s*block/);
  assert.match(mobileCssRule(".home-model-library-entry"), /min-height:\s*42px/);
});

test("home hero stages business-question controls", () => {
  assert.match(heroModelStage, /HERO_MODEL_STAGES/);
  assert.match(heroModelStage, /单车为什么变了/);
  assert.match(heroModelStage, /预算偏在哪里/);
  assert.match(heroModelStage, /趋势哪里异常/);
  assert.match(heroModelStage, /让 AI 直接分析/);
  assert.match(heroModelStage, /财务分析 AI 助手/);
  assert.match(heroModelStage, /\/finance\/margin-analysis/);
  assert.match(heroModelStage, /\/finance\/business-analysis/);
  assert.match(heroModelStage, /\/finance\/monthly-trend/);
  assert.match(heroModelStage, /\/finance\/finance-ai-assistant/);
  assert.doesNotMatch(heroModelStage, /哪个变量最影响利润/);
  assert.doesNotMatch(heroModelStage, /\/finance\/sensitivity-analysis/);
  assert.match(hero, /href="\/finance"/);
  assert.doesNotMatch(hero, /href="#finance"/);
  assert.match(hero, /handleBrowseMore/);
  assert.doesNotMatch(hero, /home-hero-question-card/);
});

test("visitor-facing copy avoids redesign-process language", () => {
  const banned = [
    "合并成",
    "改造",
    "改版",
    "旧页面",
    "旧结构",
    "不再",
    "站内索引",
    "fallback",
    "生成内容",
  ];

  for (const word of banned) {
    assert.doesNotMatch(publicHomeCopy, new RegExp(word), `Found visitor-facing process word: ${word}`);
  }
});

test("home viewport sections fill the current viewport after smooth scroll", () => {
  assert.match(homeStyles, /\.home-viewport/);
  assert.match(homeStyles, /\.home-viewport\s*\{\s*min-height:\s*100dvh;/);
  assert.doesNotMatch(homeRouteStyles, /\.home-viewport\s*\{\s*min-height:\s*min\(100dvh,\s*760px\)/);
  assert.match(homeStyles, /\.home-section\s*\{[^}]*padding:\s*clamp\(2\.6rem,\s*5\.5vh,\s*3\.8rem\)\s*0/s);
  assert.match(homeStyles, /@media\s*\(max-height:\s*820px\)\s*and\s*\(min-width:\s*769px\)\s*\{\s*\.home-viewport/s);
});

test("home continue cue stays in normal layout flow", () => {
  assert.doesNotMatch(homeRouteStyles, /\.home-hero-continue\s*\{[^}]*position:\s*absolute/s);
  assert.match(homeStyles, /\.home-hero-continue-row/);
  assert.match(cssRule(".home-hero-continue-row"), /margin-top:\s*clamp\(2\.5rem,\s*6\.2vh,\s*5\.5rem\)/);
});

test("mobile hero continue cue stays in normal flow below model cards", () => {
  const mobileContinueRow = mobileCssRule(".home-hero-continue-row");
  const mobileStagePreview = mobileCssRule(".home-hero-stage-preview");
  const mobileStageTab = mobileCssRule(".home-hero-stage-tab");

  assert.match(mobileContinueRow, /margin-top:\s*clamp\(0\.8rem,\s*2\.4svh,\s*1\.2rem\)/);
  assert.match(mobileContinueRow, /padding-bottom:\s*max\(1rem,\s*env\(safe-area-inset-bottom,\s*0px\)\)/);
  assert.doesNotMatch(mobileContinueRow, /transform:/);
  assert.match(mobileStagePreview, /min-height:\s*clamp\(124px,\s*18svh,\s*154px\)/);
  assert.match(mobileStageTab, /min-height:\s*44px/);
});

test("home thinking section uses a visual card and a clear index link", () => {
  assert.match(thinkingSection, /home-thinking-method-index/);
  assert.match(thinkingSection, /motion/);
  assert.match(thinkingSection, /whileInView/);
  assert.match(thinkingSection, /viewport=\{\{ once: true, amount: 0\.28 \}\}/);
  assert.match(thinkingSection, /home-thinking-reveal/);
  assert.match(thinkingSection, /useMemo/);
  assert.match(thinkingSection, /useState/);
  assert.match(thinkingSection, /next\/image/);
  assert.match(thinkingSection, /home-thinking-visual-card/);
  assert.match(thinkingSection, /thinking-methods-tech\.png/);
  assert.doesNotMatch(thinkingSection, /home-hero-stage\.png/);
  assert.match(thinkingSection, /THINKING_TRACKS/);
  assert.match(thinkingSection, /工具/);
  assert.match(thinkingSection, /AI创作/);
  assert.match(thinkingSection, /思考记录/);
  assert.doesNotMatch(thinkingSection, /代码型 \/ iframe \/ 独立工具/);
  assert.doesNotMatch(thinkingSection, /Notion AI 创作数据源/);
  assert.doesNotMatch(thinkingSection, /Notion 财务 \/ 观察数据源/);
  assert.match(thinkingSection, /accent:/);
  assert.match(thinkingSection, /--thinking-track-accent/);
  assert.match(thinkingSection, /--thinking-track-soft/);
  assert.match(thinkingSection, /home-thinking-track-rail/);
  assert.match(thinkingSection, /home-thinking-track-card/);
  assert.match(thinkingSection, /home-thinking-track-orbit/);
  assert.match(thinkingSection, /home-thinking-count-pill/);
  assert.match(thinkingSection, /home-thinking-preview-panel/);
  assert.match(thinkingSection, /home-thinking-preview-list/);
  assert.match(thinkingSection, /home-thinking-preview-item/);
  assert.match(thinkingSection, /home-thinking-preview-action/);
  assert.match(thinkingSection, /home-thinking-category-link/);
  assert.match(thinkingSection, /categoryHref/);
  assert.match(thinkingSection, /encodeURIComponent\(label\)/);
  assert.match(thinkingSection, /useRouter/);
  assert.match(thinkingSection, /router\.push\(href\)/);
  assert.match(thinkingSection, /openCategoryFromCard\(event,\s*track\.categoryHref\)/);
  assert.match(thinkingSection, /openCategoryFromKeyboard\(event,\s*track\.categoryHref\)/);
  assert.match(thinkingSection, /closest\("a"\)/);
  assert.match(thinkingSection, /activeTrack\.items\.slice\(0,\s*4\)/);
  assert.match(thinkingSection, /activePreviewItems\.map/);
  assert.match(thinkingSection, /查看全部 \{track\.label\}/);
  assert.match(thinkingSection, /home-thinking-featured-meta/);
  assert.doesNotMatch(thinkingSection, /把日常工作里沉淀下来的工具、AI创作和判断方法，放成可以直接打开的入口。/);
  assert.match(thinkingSection, /查看全部工具与思考/);
  assert.match(thinkingSection, /href="\/thinking-lab"/);
  assert.doesNotMatch(thinkingSection, /thinkingLabContent\.slice\(0,\s*4\)/);
  assert.doesNotMatch(thinkingLab, /thinking-tool-entry/);
  assert.match(thinkingSection, /--thinking-track-index/);
  assert.doesNotMatch(thinkingSection, /方法摘句/);
  assert.doesNotMatch(thinkingSection, /METHOD_NOTES/);
  assert.doesNotMatch(thinkingSection, /判断如何形成/);
  assert.match(homeStyles, /\.home-thinking-visual-card\s*\{/);
  assert.match(homeStyles, /\.home-thinking-method-index\s*\{/);
  assert.match(homeStyles, /grid-template-columns:\s*minmax\(280px,\s*0\.72fr\)\s*minmax\(0,\s*1\.28fr\)/);
  assert.match(homeStyles, /\.home-thinking-visual-card\s*\{[^}]*min-height:\s*clamp\(390px,\s*54vh,\s*540px\)/s);
  assert.match(cssRule(".home-thinking-visual-copy h2"), /font-family:\s*var\(--font-hero-display\)/);
  assert.match(cssRule(".home-thinking-visual-copy h2"), /font-weight:\s*500/);
  assert.match(homeStyles, /\.home-thinking-track-rail\s*\{/);
  assert.match(homeStyles, /\.home-thinking-track-card\s*\{/);
  assert.match(homeStyles, /\.home-thinking-track-card::before\s*\{/);
  assert.match(homeStyles, /\.home-thinking-track-orbit\s*\{/);
  assert.match(homeStyles, /\.home-thinking-count-pill\s*\{/);
  assert.match(homeStyles, /\.home-thinking-preview-panel\s*\{/);
  assert.match(homeStyles, /\.home-thinking-preview-list\s*\{/);
  assert.match(homeStyles, /\.home-thinking-preview-item\s*\{/);
  assert.match(homeStyles, /\.home-thinking-preview-action\s*\{/);
  assert.match(homeStyles, /\.home-thinking-category-link\s*\{/);
  assert.match(homeStyles, /\.home-thinking-featured-meta\s*\{/);
  assert.doesNotMatch(homeRouteStyles, /\.home-thinking-source-pill\s*\{/);
  assert.match(cssRule(".home-thinking-section"), /align-items:\s*center/);
  assert.match(cssRule(".home-thinking-section"), /font-family:\s*var\(--font-poppins\)/);
  assert.match(homeStyles, /\.home-section\.home-thinking-section\s*\{[^}]*padding-top:\s*clamp\(4\.6rem,\s*8vh,\s*6\.2rem\)/s);
  assert.doesNotMatch(homeRouteStyles, /\.home-thinking-list\s*\{/);
  assert.match(homeStyles, /@keyframes\s+home-thinking-card-rise/);
  assert.match(cssRule(".home-thinking-reveal"), /will-change:\s*transform,\s*opacity/);
  assert.match(cssRule(".home-thinking-track-card"), /animation:\s*home-thinking-card-rise/);
  assert.match(cssRule(".home-thinking-visual-card"), /animation:\s*home-thinking-card-rise/);
  assert.match(cssRule(".home-thinking-preview-item strong"), /font-weight:\s*650/);
  assert.match(cssRule(".home-thinking-track-card p"), /font-weight:\s*450/);
  assert.doesNotMatch(cssRule(".home-thinking-preview-item strong"), /font-weight:\s*800/);
  assert.doesNotMatch(cssRule(".home-thinking-track-label"), /font-weight:\s*900/);
});

test("home thinking section keeps its visual card readable in short desktop viewports", () => {
  assert.match(homeStyles, /@media\s*\(max-height:\s*820px\)\s*and\s*\(min-width:\s*769px\)[\s\S]*\.home-section\.home-thinking-section\s*\{[\s\S]*padding-top:\s*clamp\(5rem,\s*10\.5vh,\s*6rem\)[\s\S]*padding-bottom:\s*clamp\(0\.9rem,\s*2vh,\s*1\.4rem\)/s);
  assert.match(homeStyles, /@media\s*\(max-height:\s*820px\)\s*and\s*\(min-width:\s*769px\)[\s\S]*\.home-thinking-visual-card\s*\{[\s\S]*min-height:\s*clamp\(410px,\s*62dvh,\s*460px\)/s);
  assert.match(homeStyles, /@media\s*\(max-height:\s*820px\)\s*and\s*\(min-width:\s*769px\)[\s\S]*\.home-thinking-visual-copy h2\s*\{[\s\S]*font-size:\s*clamp\(1\.75rem,\s*3\.1vw,\s*2\.35rem\)/s);
  assert.match(homeStyles, /@media\s*\(max-height:\s*820px\)\s*and\s*\(min-width:\s*769px\)[\s\S]*\.home-thinking-preview-item:nth-child\(n \+ 4\)\s*\{[\s\S]*display:\s*none/s);
  assert.match(homeStyles, /@media\s*\(max-height:\s*820px\)\s*and\s*\(min-width:\s*769px\)[\s\S]*\.home-thinking-track-card p\s*\{[\s\S]*-webkit-line-clamp:\s*1/s);
});

test("home thinking count pills remain legible on the image card and category cards", () => {
  assert.match(homeRouteStyles, /--home-thinking-preview-count-pill-bg:\s*color-mix\(in srgb,\s*var\(--background\) 92%,\s*transparent\)/);
  assert.match(homeRouteStyles, /--home-thinking-preview-count-pill-text:\s*color-mix\(in srgb,\s*var\(--thinking-track-accent,\s*var\(--background\)\) 70%,\s*var\(--foreground\)\)/);
  assert.match(homeRouteStyles, /--home-thinking-track-count-pill-bg:\s*color-mix\(in srgb,\s*var\(--thinking-track-accent,\s*var\(--accent-secondary\)\) 16%,\s*var\(--card\)\)/);
  assert.match(homeRouteStyles, /--home-thinking-track-count-pill-text:\s*color-mix\(in srgb,\s*var\(--thinking-track-accent,\s*var\(--accent-secondary\)\) 82%,\s*var\(--foreground\)\)/);
  assert.match(homeStyles, /\.home-thinking-preview-panel \.home-thinking-count-pill\s*\{[\s\S]*background:\s*var\(--home-thinking-preview-count-pill-bg\)[\s\S]*color:\s*var\(--home-thinking-preview-count-pill-text\)[\s\S]*box-shadow:\s*var\(--home-thinking-preview-count-pill-shadow\)/s);
  assert.match(homeStyles, /\.home-thinking-track-head \.home-thinking-count-pill\s*\{[\s\S]*min-width:\s*58px[\s\S]*justify-content:\s*center[\s\S]*background:\s*var\(--home-thinking-track-count-pill-bg\)[\s\S]*color:\s*var\(--home-thinking-track-count-pill-text\)[\s\S]*box-shadow:\s*var\(--home-thinking-track-count-pill-shadow\)/s);
});

test("home thinking mobile stacks category cards vertically", () => {
  assert.match(homeStyles, /@media\s*\(max-width:\s*768px\)[\s\S]*\.home-section\.home-thinking-section\s*\{[\s\S]*scroll-margin-top:\s*0[\s\S]*padding-top:\s*clamp\(2\.6rem,\s*6\.1svh,\s*3\.3rem\)[\s\S]*padding-bottom:\s*clamp\(1\.1rem,\s*3svh,\s*1\.7rem\)/s);
  assert.match(homeStyles, /@media\s*\(max-width:\s*768px\)[\s\S]*\.home-thinking-visual-card\s*\{[\s\S]*min-height:\s*clamp\(330px,\s*43svh,\s*370px\)/s);

  const mobileThinkingRail = mobileCssRule(".home-thinking-track-rail");
  assert.match(mobileThinkingRail, /display:\s*grid/);
  assert.match(mobileThinkingRail, /grid-template-columns:\s*1fr/);
  assert.match(mobileThinkingRail, /gap:\s*8px/);
  assert.match(mobileThinkingRail, /margin-inline:\s*0/);
  assert.match(mobileThinkingRail, /overflow:\s*visible/);
  assert.match(mobileThinkingRail, /padding:\s*0/);
  assert.doesNotMatch(mobileThinkingRail, /overflow-x:\s*auto/);
  assert.doesNotMatch(mobileThinkingRail, /scroll-snap-type/);

  assert.match(homeStyles, /@media\s*\(max-width:\s*768px\)[\s\S]*\.home-thinking-track-card\s*\{[\s\S]*width:\s*100%[\s\S]*min-height:\s*82px[\s\S]*padding:\s*0\.72rem\s*0\.9rem/s);
  assert.match(homeStyles, /@media\s*\(max-width:\s*768px\)[\s\S]*\.home-thinking-track-card p\s*\{[\s\S]*font-size:\s*11\.5px[\s\S]*line-height:\s*1\.42[\s\S]*-webkit-line-clamp:\s*1/s);
  assert.doesNotMatch(homeRouteStyles, /@media\s*\(max-width:\s*768px\)[\s\S]*\.home-thinking-track-card\s*\{[\s\S]*flex:\s*0\s*0\s*min\(82vw,\s*320px\)[\s\S]*\}/s);
  assert.doesNotMatch(homeRouteStyles, /@media\s*\(max-width:\s*768px\)[\s\S]*\.home-thinking-track-card\s*\{[\s\S]*scroll-snap-align/s);
});

test("thinking lab separates tools from source-backed reading categories", () => {
  const ai = { slug: "a", title: "A", description: "", href: "/thinking-lab/a/", legacyCategory: "ai" };
  const finance = { slug: "f", title: "F", description: "", href: "/thinking-lab/f/", legacyCategory: "finance" };
  const essay = { slug: "e", title: "E", description: "", href: "/thinking-lab/e/", legacyCategory: "essays" };
  const tool = { slug: "study-cards", title: "T", description: "", href: "/tools/study-cards/", source: "hosted-tool" };
  assert.equal(getDisplayCategory(tool), "工具");
  assert.equal(getDisplayCategory(ai), "AI创作");
  assert.equal(getDisplayCategory(finance), "思考记录");
  assert.equal(getDisplayCategory(essay), "思考记录");
  assert.equal(getDisplayCategory({}), "思考记录");

  const view = resolveThinkingLabView([tool, ai, finance, essay]);
  assert.deepEqual(view.categories, [{ name: "全部", count: 3 }, { name: "AI创作", count: 1 }, { name: "思考记录", count: 2 }]);
  assert.deepEqual(view.toolItems, [tool]);
  assert.deepEqual(view.visibleArticles, [ai, finance, essay]);
  assert.deepEqual(resolveThinkingLabView([tool, finance]).categories.map(({ name }) => name), ["全部", "思考记录"]);

  assert.match(thinkingLab, /thinking-main-grid/);
  assert.match(thinkingLab, /thinking-content-panel/);
  assert.match(thinkingLab, /thinking-tools-panel/);
  assert.match(thinkingLab, /thinking-filter-chips/);
  assert.match(thinkingLab, /thinking-tool-card/);
  assert.match(thinkingLab, /thinking-article-card/);
  assert.doesNotMatch(thinkingLab, /thinking-filters/);
  assert.doesNotMatch(thinkingLab, /thinking-mobile-filters/);
  assert.doesNotMatch(thinkingLab, /thinking-article-head/);
  assert.match(thinkingLab, /打开工具/);
  assert.match(thinkingLab, /阅读/);
  assert.doesNotMatch(thinkingLab, /thinking-index-list/);
  assert.match(thinkingLabContent, /category:\s*"工具"/);
  assert.match(thinkingLabContent, /source:\s*"hosted-tool"/);
  assert.doesNotMatch(thinkingLabContent, /category:\s*"AI 工作流",\s*\n\s*href:\s*"\/tools\/subtitle-workbench"/);
});

test("home animation polish respects reduced-motion preferences", () => {
  assert.match(homeRouteStyles, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(homeRouteStyles, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.home-thinking-reveal/s);
  assert.match(homeRouteStyles, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.home-thinking-track-card/s);
});

test("contact section reads Lucas contact details from site config", () => {
  assert.doesNotMatch(contactSection, new RegExp("\\u6c7d\\u8f66\\u51fa\\u6d77", "u"));
  assert.match(contactSection, /经营分析 · 财务模型 · AI 实践/);
  assert.match(contactSection, /siteConfig\.links\?\.email/);
  assert.doesNotMatch(contactSection, /tel:|电话|微信|WECHAT/);
  // The Chinese name appears once, in the footer, so searches for it can find the site.
  assert.match(contactSection, /<span>© \{SITE_NAME_WITH_ZH\}<\/span>/);
  assert.doesNotMatch(siteConfigSource, /phone|殷鹏焘|Yinpengtao/);
});
