/**
 * 重新截首页每一屏的静态画面。改了 src/components/home/stage/ 之后运行：
 *   npm run build && npm run start -- -p 3100
 *   node scripts/capture-home-posters.mjs
 */
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const NAMES = ["hero", "car", "bridge", "charts", "goal", "contact", "more"];
const OUT = new URL("../public/images/home/stage/", import.meta.url);
const url = process.argv[2] ?? "http://127.0.0.1:3100/?stage=3d";

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
for (const [suffix, width, height, scale] of [["", 1600, 1000, 1], ["-mobile", 390, 844, 2]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.goto(url);
  await page.waitForSelector('[data-stage="on"]');
  // 只留画布：文字、导航、助手按钮由页面自己画
  await page.addStyleTag({ content: "body * { visibility: hidden } [data-stage-canvas] canvas { visibility: visible }" });
  for (const [index, name] of NAMES.entries()) {
    await page.evaluate((i) => {
      const top = document.querySelectorAll("[data-stage] section")[i].getBoundingClientRect().top + scrollY;
      scrollTo(0, top + (i ? innerHeight * 0.05 : 0));
    }, index);
    await page.waitForTimeout(1800);
    const { size } = await sharp(await page.screenshot()).webp({ quality: 80 }).toFile(new URL(`${name}${suffix}.webp`, OUT).pathname);
    console.log(`${name}${suffix}`, `${Math.round(size / 1024)} KB`);
  }
  await page.close();
}
await browser.close();

// 首屏的模糊预览直接写进 HTML，图片下载完之前也不会是空的
const preview = async (file) => {
  const data = await sharp(new URL(file, OUT).pathname).resize({ width: 40 }).webp({ quality: 45 }).toBuffer();
  return `data:image/webp;base64,${data.toString("base64")}`;
};
const previews = { wide: await preview("hero.webp"), tall: await preview("hero-mobile.webp") };
await writeFile(new URL("../src/components/home/stage/hero-preview.json", import.meta.url), `${JSON.stringify(previews, null, 2)}\n`);
