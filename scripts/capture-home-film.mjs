/**
 * 录首页动画（给没有显卡加速的电脑看，见 src/components/home/stage/film.js）。
 * 改了 src/components/home/stage/ 之后，和静态画面一起重新生成：
 *   npm run build && npm run start -- -p 3100
 *   node scripts/capture-home-posters.mjs && node scripts/capture-home-film.mjs
 * 只有几屏变了时，后面加上屏的序号，可以分几个窗口同时录：node scripts/capture-home-film.mjs http://127.0.0.1:3100 0,2
 * 需要本机有 Google Chrome 和 ffmpeg。网页时钟由脚本控制，每一帧走固定的 1/60 秒。
 */
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { BRIDGE_HOPS, DRIVE, heroHops } from "../src/components/home/stage/poses.js";

const OUT = new URL("../public/videos/home/", import.meta.url).pathname;
const url = `${process.argv[2] ?? "http://127.0.0.1:3100"}/?stage=3d`;
const only = process.argv[3]?.split(",").map(Number);
const FPS = 30, WIDTH = 1440, HEIGHT = 720, BLEND = 15, MOVE_FRAMES = 36;

// 每屏循环多久（秒）。有小球在跳的两屏、车在开的那屏，都正好录一圈；整个画面都在动的那屏压得狠一点，不然文件太大
const CHART_SECONDS = 1.8;
const LOOPS = [
  { seconds: heroHops(false).seconds },
  { seconds: DRIVE.belt / DRIVE.speed, crf: 29 },
  { seconds: BRIDGE_HOPS.seconds },
  { seconds: 4 * CHART_SECONDS, clicks: [0, 1, 2, 3].map((n) => ({ at: 0.6 + n * CHART_SECONDS, x: 0.62, y: 0.35 })) },
  { seconds: 7, clicks: [{ at: 0.8, x: 0.76, y: 0.42 }, { at: 4.1, x: 0.6, y: 0.5 }] },
  { seconds: 2 },
  { seconds: 5 },
];

await mkdir(OUT, { recursive: true });
const temp = await mkdtemp(path.join(tmpdir(), "home-film-"));
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
await page.addInitScript(() => {
  let queue = [], id = 0, now = 0, seed = 7;
  window.requestAnimationFrame = (callback) => { queue.push([++id, callback]); return id; };
  window.cancelAnimationFrame = (target) => { queue = queue.filter(([key]) => key !== target); };
  window.advance = (frames) => {
    for (let i = 0; i < frames; i++) {
      const current = queue;
      queue = [];
      now += 1000 / 60;
      for (const [, callback] of current) callback(now);
    }
  };
  Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
});
await page.goto(url);
await page.waitForSelector("[data-stage-canvas] canvas", { state: "attached" });
// 着色器在后台编译，画出第一帧才算准备好
await page.waitForFunction(() => { window.advance(1); return Boolean(document.querySelector('[data-stage="on"]')); }, null, { polling: 50 });
await page.addStyleTag({ content: "body * { visibility: hidden } [data-stage-canvas], [data-stage-canvas] canvas, [data-stage-tip], [data-stage-tip] * { visibility: visible } [data-stage-canvas] { opacity: 1 !important; transition: none !important }" });

const step = (at, frames = 2) => page.evaluate(([position, count]) => {
  document.querySelector("[data-stage-canvas]").parentElement.stageAt = position;
  window.advance(count);
}, [at, frames]);
const shoot = () => page.screenshot({ type: "jpeg", quality: 96 });

async function encode(name, frames, extra) {
  const directory = path.join(temp, name);
  await mkdir(directory);
  await Promise.all(frames.map((frame, i) => writeFile(path.join(directory, `${String(i).padStart(4, "0")}.jpg`), frame)));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(directory, "%04d.jpg"),
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-profile:v", "high",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", ...extra, "-movflags", "+faststart", path.join(OUT, `${name}.mp4`)]);
}

/** 循环的开头和结尾之后多录的一段互相淡入，接缝就看不出来。 */
async function seamless(frames, length) {
  const loop = frames.slice(0, length);
  for (let i = 0; i < BLEND; i++) {
    const raw = await Promise.all([frames[length + i], frames[i]].map((frame) => sharp(frame).removeAlpha().raw().toBuffer()));
    const weight = i / BLEND, mixed = Buffer.alloc(raw[0].length);
    for (let k = 0; k < mixed.length; k++) mixed[k] = raw[0][k] * (1 - weight) + raw[1][k] * weight;
    loop[i] = await sharp(mixed, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }).jpeg({ quality: 96 }).toBuffer();
  }
  return loop;
}

for (const [scene, { seconds, clicks = [], crf = 24 }] of LOOPS.entries()) {
  if (only && !only.includes(scene)) continue;
  // 先停稳，再把时钟拨回 0：小球从静态画面里的位置起跳
  await step(scene, 120);
  await page.evaluate(() => { document.querySelector("[data-stage-canvas]").parentElement.stageRestart = true; });
  const length = Math.round(seconds * FPS), frames = [];
  for (let i = 0; i < length + BLEND; i++) {
    for (const { at, x, y } of clicks) if (Math.round(at * FPS) === i) {
      await page.evaluate(([clientX, clientY]) => document.querySelector("[data-stage-canvas] canvas")
        .dispatchEvent(new MouseEvent("click", { clientX, clientY, bubbles: true })), [x * WIDTH, y * HEIGHT]);
    }
    await step(scene);
    frames.push(await shoot());
  }
  await encode(`loop-${scene}`, await seamless(frames, length), ["-crf", String(crf)]);
  if (scene < LOOPS.length - 1) {
    const move = [];
    for (let i = 0; i < MOVE_FRAMES; i++) {
      await step(scene + i / (MOVE_FRAMES - 1));
      move.push(await shoot());
    }
    // 每帧都是关键帧，滚动时才能随意前后拖
    await encode(`move-${scene}`, move, ["-crf", "27", "-g", "1"]);
  }
  console.log(`第 ${scene + 1} 屏完成`);
}
await browser.close();
await rm(temp, { recursive: true });
