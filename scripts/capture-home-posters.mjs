/**
 * 重新截首页每一屏的静态画面。改了 src/components/home/stage/ 之后运行：
 *   npm run build && npm run start -- -p 3100
 *   node scripts/capture-home-posters.mjs
 */
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { PerspectiveCamera, Vector3 } from "three";
import { CAMERAS, heroHops, MOBILE_DISTANCE, MOBILE_SHIFT_Y } from "../src/components/home/stage/poses.js";

const NAMES = ["hero", "car", "bridge", "charts", "goal", "contact", "more"];
const OUT = new URL("../public/images/home/stage/", import.meta.url);
const url = process.argv[2] ?? "http://127.0.0.1:3100/?stage=3d";

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
// 电脑版和录好的动画同是 2:1，两者切换时画面对得上，也最接近浏览器窗口的比例。
// 手机版只按高度构图，所以截宽一些，任何手机按高度铺满都和 3D 对得上。
// 减少动态模式会让 3D 停在第 0 秒，也就是它亮相时的样子。
for (const [suffix, width, height, scale, quality] of [["", 1600, 800, 1.25, 80], ["-mobile", 640, 844, 2, 76]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: "reduce" });
  // 页面在后台时 3D 不会因为慢就降画质；借这一点，电脑正忙时截出来的也是最高画质
  await page.addInitScript(() => Object.defineProperty(document, "hidden", { get: () => true }));
  await page.goto(url);
  await page.waitForSelector('[data-stage="on"]');
  // 只留画布：文字和导航由页面自己画
  await page.addStyleTag({ content: "body * { visibility: hidden } [data-stage-canvas] canvas { visibility: visible }" });
  for (const [index, name] of NAMES.entries()) {
    await page.evaluate((i) => {
      const top = document.querySelectorAll("[data-stage] section")[i].getBoundingClientRect().top + scrollY;
      scrollTo(0, top + (i ? innerHeight * 0.05 : 0));
    }, index);
    await frames(page, 90);
    if (suffix && !index) {
      // 手机首屏的小球单独存，画面里不留
      await saveHeroBall(await page.screenshot(), width, height, scale);
      await hideBall(page, true);
    }
    const { size } = await sharp(await page.screenshot()).webp({ quality }).toFile(new URL(`${name}${suffix}.webp`, OUT).pathname);
    if (suffix && !index) await hideBall(page, false);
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

async function hideBall(page, hide) {
  await page.evaluate((value) => { document.querySelector("[data-stage]").stageHideBall = value; }, hide);
  await frames(page, 6);
}

/** 等画面再画这么多帧，电脑慢也不会截早了。 */
function frames(page, count) {
  return page.evaluate((n) => new Promise((done) => {
    const next = () => (n-- ? requestAnimationFrame(next) : done());
    next();
  }), count);
}

/** 小球的图片，以及它在 3D 里每一刻落在屏幕哪里（CSS 关键帧，单位是小球自己的大小，所以任何屏幕都对得上）。 */
async function saveHeroBall(screenshot, width, height, scale) {
  const camera = new PerspectiveCamera(26, width / height, 1, 260);
  const [azimuth, elevation, , x, y, z] = CAMERAS[0], distance = MOBILE_DISTANCE[0], rad = Math.PI / 180;
  camera.position.set(
    x + Math.sin(azimuth * rad) * Math.cos(elevation * rad) * distance,
    y + Math.sin(elevation * rad) * distance,
    z + Math.cos(azimuth * rad) * Math.cos(elevation * rad) * distance,
  );
  camera.lookAt(x, y, z);
  camera.setViewOffset(width, height, 0, height * MOBILE_SHIFT_Y[0], width, height);
  camera.updateMatrixWorld();
  const { at, moments, seconds } = heroHops(true);
  const place = (time) => {
    const { x: ballX, y: ballY, squash } = at(time), point = new Vector3(ballX, ballY, 0).project(camera);
    return [(point.x * width) / 2, ((1 - point.y) * height) / 2, squash];
  };
  const radius = (height / 2 / Math.tan(13 * rad)) * 0.42 / distance, size = radius * 2;
  const percent = (value) => `${((value / size) * 100).toFixed(1)}%`;
  const steps = moments.map((time) => {
    const [left, top, squash] = place(time);
    const flat = squash < 1 ? ` scale(${(1 / Math.sqrt(squash)).toFixed(3)},${squash.toFixed(3)})` : "";
    return `${((time / seconds) * 100).toFixed(2)}%{transform:translate(${percent(left - radius)},${percent(top - radius)})${flat}}`;
  });
  const [left, top] = place(0), pixels = Math.round(size * scale);
  const mask = Buffer.from(`<svg width="${pixels}" height="${pixels}"><circle cx="50%" cy="50%" r="${pixels / 2 - 0.6}"/></svg>`);
  const ball = await sharp(screenshot)
    .extract({ left: Math.round((width / 2 + left - radius) * scale), top: Math.round((top - radius) * scale), width: pixels, height: pixels })
    .ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).webp({ quality: 85 }).toBuffer();
  await writeFile(new URL("../src/components/home/stage/hero-ball.json", import.meta.url), `${JSON.stringify({
    image: `data:image/webp;base64,${ball.toString("base64")}`,
    size: `${((size / height) * 100).toFixed(3)}%`,
    duration: `${seconds.toFixed(4)}s`,
    keyframes: `@keyframes hero-ball{${steps.join("")}}`,
  }, null, 2)}\n`);
}
