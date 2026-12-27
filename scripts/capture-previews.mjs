/**
 * 重拍“财务模型”和“工具与思考”两页那块屏幕上的图：打开真实界面，收起工具栏，只留标题、关键数字和一张图。
 * 改了界面之后运行：
 *   npm run build && npm run start -- -p 3100
 *   node scripts/capture-previews.mjs [地址] [只拍哪几个]
 * 字幕工作台不在这个仓库里，要先在本机跑起来、放进示例字幕，再加上 SUBTITLE_URL=http://127.0.0.1:端口。
 */
import { chromium } from "@playwright/test";
import sharp from "sharp";

const OUT = new URL("../public/images/product-stage/", import.meta.url);
/** 和页面上那块屏幕同是 1.6:1（Night.module.css 的 .above），放上去不用再裁。 */
const FRAME = { width: 1024, height: 640, scale: 2 };
const hide = (...selectors) => `${selectors.join(",")}{display:none!important}`;

/** 图表制作工具：换上它自带的暖白主题，选好画幅，字放大一点。 */
const chartStyle = async (page) => {
  await page.locator("#tabs button", { hasText: "样式" }).click();
  await page.locator('#themes [data-theme="claude"]').click();
  await page.locator("#presets button", { hasText: "4:3" }).click();
  await page.locator('[data-k="fontScale"]').fill("1.35");
  await page.locator("#tabs button", { hasText: "数据" }).click();
};

const BC_EXTRAS = [".control-deck", ".maintenance-note", ".project-assumptions", ".operating-kpi-comparison", ".operating-metrics~.panel", ".model-comparison-toolbar"];
const BC_TIGHT = ".operating-metrics~*,.model-analysis,.model-comparison{margin-top:0!important;padding-top:0!important}";
const CHART_EXTRAS = ["#top", "#dock", "#tabs", ".xl-tools", ".xl-fbar", ".xl-foot", "#seriesBar", "#status", "#resizeHandle"];

/** 守门小游戏：踢一个点球，拍助跑的那一下。 */
const runUp = async (page) => {
  await page.waitForFunction(() => Reflect.get(window, "goalkeeperBootStatus") === "started");
  await page.waitForTimeout(1200);
  await page.locator(".mode-button[data-mode=penalty]").click();
  await page.locator("#startButton").click();
  await page.waitForTimeout(1600);
  await page.evaluate(() => Reflect.get(window, "goalkeeperRuntime").forceSave());
  await page.waitForFunction(() => document.querySelector("#stage").dataset.playerKick === "aim", null, { timeout: 20_000 });
  await page.waitForTimeout(900);
  await page.keyboard.down("Space");
  await page.waitForTimeout(480);
  await page.keyboard.up("Space");
  await page.waitForTimeout(380);
};

const PAGES = {
  "unit-attribution": {
    path: "/tools/margin-analysis/index.html",
    css: `${hide(".top")}main{padding-top:16px}.hero{margin-bottom:6px}`,
  },
  checkmi: {
    path: "/checkmi/",
    css: `${hide(...BC_EXTRAS, ".model-matrix-panel")}${BC_TIGHT}.workspace{padding-top:22px!important}.operating-metrics{margin:26px 0 2px!important}`,
  },
  "budget-dashboard": {
    path: "/design/",
    css: `${hide(".title-row", ".scope-bar", ".metric-note", ".scope-foot", ".roll-keyline", ".month-grid", ".panel ~ .panel")}.lead{padding-top:62px!important}.metrics{margin-bottom:10px!important}`,
  },
  "chart-maker": {
    path: "/charts/",
    before: chartStyle,
    css: `${hide(...CHART_EXTRAS)}:root{--panelW:372px!important}#app{grid-template-rows:1fr!important}
      #pane-data{padding-top:16px!important}.xl-wrap{height:608px!important}#canvasWrap{padding:32px!important}`,
  },
  goalkeeper: { path: "/tools/goalkeeper-landscape/", before: runUp, settle: 0, css: "", view: { ...FRAME, scale: 1.5 } },
  ...(process.env.SUBTITLE_URL && {
    "subtitle-workbench": { path: process.env.SUBTITLE_URL, view: { width: 1280, height: 800, scale: 1.6 }, css: "" },
  }),
};

const [url = "http://127.0.0.1:3100", ...only] = process.argv.slice(2);
// 游戏要用显卡画，不然人物和草地的细节出不来
const browser = await chromium.launch({ channel: "chrome", args: process.platform === "darwin" ? ["--use-angle=metal", "--ignore-gpu-blocklist"] : [] });
const jobs = Object.entries(PAGES).filter(([name]) => !only.length || only.includes(name));

await Promise.all(jobs.map(async ([name, { path, before, css, settle = 900, view = FRAME }]) => {
  const { width, height, scale } = view;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: "reduce" });
  await page.goto(new URL(path, url).href, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll("model-nav").forEach((nav) => nav.remove()));
  await before?.(page);
  await page.addStyleTag({ content: `html{overflow:hidden!important;scrollbar-gutter:auto!important}${css}` });
  await page.evaluate(() => { document.activeElement?.blur(); window.dispatchEvent(new Event("resize")); });
  await page.waitForTimeout(settle);
  const { size } = await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(new URL(`${name}-preview.webp`, OUT).pathname);
  console.log(name, `${Math.round(size / 1024)} KB`);
  await page.close();
}));
await browser.close();
