/**
 * 重拍模型库卡片上的预览图：打开真实界面，收起工具栏，只留标题、关键数字和一张图。
 * 每个模型两张：电脑卡片用宽图，手机卡片用方图。改了模型界面之后运行：
 *   npm run build && npm run start -- -p 3100
 *   node scripts/capture-model-previews.mjs [地址] [只拍哪几个]
 */
import { chromium } from "@playwright/test";
import sharp from "sharp";

const OUT = new URL("../public/images/product-stage/", import.meta.url);
/** 宽图和卡片同是 1.85:1，方图接近手机缩略图的形状，这样放上去都不用再裁。 */
const FRAMES = {
  "": { width: 1024, height: 553, scale: 1.5 },
  "-mobile": { width: 390, height: 390, scale: 1.25 },
};
const hide = (...selectors) => `${selectors.join(",")}{display:none!important}`;

/** 图表制作工具：换上它自带的暖白主题，选好画幅，字放大一点。 */
const chartStyle = (shape, fontScale) => async (page) => {
  await page.locator("#tabs button", { hasText: "样式" }).click();
  await page.locator('#themes [data-theme="claude"]').click();
  await page.locator("#presets button", { hasText: shape }).click();
  await page.locator('[data-k="fontScale"]').fill(String(fontScale));
  await page.locator("#tabs button", { hasText: "数据" }).click();
};

const BC_EXTRAS = [".control-deck", ".maintenance-note", ".project-assumptions", ".operating-kpi-comparison", ".operating-metrics~.panel", ".model-comparison-toolbar"];
const BC_TIGHT = ".operating-metrics~*,.model-analysis,.model-comparison{margin-top:0!important;padding-top:0!important}";
const CHART_EXTRAS = ["#top", "#dock", "#tabs", ".xl-tools", ".xl-fbar", ".xl-foot", "#seriesBar", "#status", "#resizeHandle"];

const MODELS = {
  "unit-attribution": {
    path: "/tools/margin-analysis/index.html",
    "": { css: `${hide(".top")}main{padding-top:14px}` },
    "-mobile": { css: hide(".top") },
  },
  checkmi: {
    path: "/checkmi/",
    "": { css: `${hide(...BC_EXTRAS)}${BC_TIGHT}.workspace{padding-top:12px!important}.operating-metrics{margin:18px 0 -8px!important}` },
    "-mobile": { css: `${hide(...BC_EXTRAS, ".topbar", ".operating-kpi:nth-child(-n+3)")}${BC_TIGHT}.operating-metrics{margin:16px 0 -10px!important}` },
  },
  "budget-dashboard": {
    path: "/design/",
    "": { css: `${hide(".title-row", ".scope-bar", ".metric-note", ".scope-foot", ".roll-keyline", ".month-grid")}.lead{padding-top:37px!important}` },
    "-mobile": { css: hide(".title-row", ".scope-bar", ".metric-note", ".scope-foot") },
  },
  "chart-maker": {
    path: "/charts/",
    "": {
      before: chartStyle("4:3", 1.35),
      css: `${hide(...CHART_EXTRAS)}:root{--panelW:372px!important}#app{grid-template-rows:1fr!important}
        #pane-data{padding-top:16px!important}.xl-wrap{height:560px!important}#canvasWrap{padding:32px!important}`,
    },
    "-mobile": {
      before: chartStyle("方形", 1.4),
      css: `${hide(...CHART_EXTRAS, "#panel")}#app{grid-template-rows:1fr!important}#main{grid-template-columns:1fr!important}
        #canvasWrap{padding:0!important}#chart{width:390px!important;height:390px!important}`,
    },
  },
};

const [url = "http://127.0.0.1:3100", ...only] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "chrome" });
const jobs = Object.entries(MODELS)
  .filter(([name]) => !only.length || only.includes(name))
  .flatMap(([name, model]) => Object.keys(FRAMES).map((suffix) => ({ name, suffix, path: model.path, ...model[suffix] })));

await Promise.all(jobs.map(async ({ name, suffix, path, before, css }) => {
  const { width, height, scale } = FRAMES[suffix];
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: "reduce" });
  await page.goto(new URL(path, url).href, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll("model-nav").forEach((nav) => nav.remove()));
  await before?.(page);
  await page.addStyleTag({ content: `html{overflow:hidden!important;scrollbar-gutter:auto!important}${css}` });
  await page.evaluate(() => { document.activeElement?.blur(); window.dispatchEvent(new Event("resize")); });
  await page.waitForTimeout(900);
  const { size } = await sharp(await page.screenshot()).webp({ quality: 88 }).toFile(new URL(`${name}-preview${suffix}.webp`, OUT).pathname);
  console.log(`${name}${suffix}`, `${Math.round(size / 1024)} KB`);
  await page.close();
}));
await browser.close();
