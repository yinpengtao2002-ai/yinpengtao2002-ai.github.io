import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const homePage = await read("../src/app/page.tsx");
const homeStage = await read("../src/components/home/HomeStage.tsx");
const stageStyles = await read("../src/components/home/HomeStage.module.css");
const stageScene = await read("../src/components/home/stage/scene.js");
const stageFilm = await read("../src/components/home/stage/film.js");
const stageShared = await read("../src/components/home/stage/shared.js");
const thinkingLab = await read("../src/components/thinking/ThinkingLabIndex.tsx");
const thinkingLabContent = await read("../src/lib/data/thinkingLabContent.ts");
const siteConfigSource = await read("../src/lib/config/site.ts");
const globals = await read("../src/app/globals.css");
const poses = await import("../src/components/home/stage/poses.js");

function rootHexToken(tokenName) {
  const tokenPattern = new RegExp(`${tokenName}:\\s*(#[0-9a-fA-F]{6})`);
  const match = globals.match(tokenPattern);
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

test("homepage shows one work per screen in the agreed order", () => {
  assert.match(homePage, /<HomeStage \/>/);
  const titles = [...homeStage.matchAll(/<Scene[^>]*title="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(titles, ["BC 经济性分析", "单车归因", "图表制作工具", "守门小游戏", "联系我"]);
  assert.match(homeStage, /<h1>[\s\S]*Lucas Yin[\s\S]*<\/h1>/);
  assert.match(homeStage, /<h2>其他<\/h2>/);
  // 财务分析 AI 助手已经下线
  assert.doesNotMatch(homeStage, /finance-ai-assistant/);
});

test("every homepage screen has a pose, wall, light and camera", () => {
  const screens = (homeStage.match(/<Scene[\s>]/g) ?? []).length + (homeStage.match(/<section id="(?:home|more)"/g) ?? []).length;
  assert.equal(screens, 7);
  for (const mobile of [false, true]) assert.equal(poses.scenePoses(mobile).length, screens);
  for (const name of ["CAMERAS", "MOBILE_DISTANCE", "SHIFT_X", "SHIFT_Y", "MOBILE_SHIFT_Y", "WALL", "INK", "LIGHTS"]) {
    assert.equal(poses[name].length, screens, `${name} should cover every screen`);
  }
});

test("the attribution screen's illustrative numbers add up", () => {
  const value = (name) => Number(poses.BRIDGE_LABELS[name][1].replace("−", "-"));
  const total = ["A", "d1", "d2", "d3", "d4"].reduce((sum, name) => sum + value(name), 0);
  assert.equal(total.toFixed(1), value("B").toFixed(1));
});

test("homepage links stay inside the site and reach the backup pages", () => {
  for (const href of ["/checkmi/", "/finance/margin-analysis", "/charts/", "/tools/goalkeeper-landscape", "/thinking-lab", "/finance", "/tools/study-cards", "/tools/subtitle-workbench", "/design/"]) {
    assert.ok(homeStage.includes(`"${href}"`), `homepage should link to ${href}`);
  }
  assert.doesNotMatch(homeStage, /https:\/\/yinpengtao\.cn/);
});

test("homepage 3D is preloaded with the page, cleans up and has a plain fallback", () => {
  assert.doesNotMatch(homeStage, /from "three/);
  assert.match(homeStage, /import\("\.\/stage\/Loader\.js"\)/);
  assert.match(homeStage, /dataset\.stage = "failed"/);
  assert.match(stageStyles, /\[data-stage="failed"\]/);
  assert.match(stageScene, /renderer\.dispose\(\)/);
  assert.match(stageScene, /listeners\.abort\(\)/);
  assert.match(stageScene, /cancelAnimationFrame\(frame\)/);
});

test("every homepage screen has a small still picture for before and without 3D", async () => {
  const names = ["hero", ...[...homeStage.matchAll(/<Scene[^>]*poster="([^"]+)"/g)].map((match) => match[1]), "more"];
  assert.equal(names.length, 7);
  for (const name of names) for (const suffix of ["", "-mobile"]) {
    const file = await readFile(new URL(`../public/images/home/stage/${name}${suffix}.webp`, import.meta.url));
    assert.ok(file.length > 5_000 && file.length < 80_000, `${name}${suffix} is ${file.length} bytes`);
  }
  assert.match(stageScene, /webglcontextlost/);
});

test("homepage motion respects reduced-motion and steps quality down on slow graphics", () => {
  assert.match(stageScene, /prefers-reduced-motion: reduce/);
  assert.match(stageScene, /watchFrameRate/);
  assert.match(stageShared, /swiftshader/);
  assert.match(homeStage, /hasGraphicsAcceleration/);
});

test("computers without graphics acceleration get a recorded clip for every screen and every change", async () => {
  const screens = poses.WALL.length;
  const names = [...Array.from({ length: screens }, (_, i) => `loop-${i}`), ...Array.from({ length: screens - 1 }, (_, i) => `move-${i}`)];
  for (const name of names) {
    const file = await readFile(new URL(`../public/videos/home/${name}.mp4`, import.meta.url));
    assert.ok(file.length > 20_000 && file.length < 700_000, `${name} is ${file.length} bytes`);
  }
  assert.doesNotMatch(stageFilm + stageShared, /from "three/);
});

test("new homepage recordings get a new address, so returning visitors do not see cached old ones", async () => {
  const hash = createHash("sha256");
  for (const folder of ["../public/images/home/stage/", "../public/videos/home/"]) {
    const url = new URL(folder, import.meta.url);
    for (const name of (await readdir(url)).filter((file) => /^[a-z].*\.(webp|mp4)$/.test(file)).sort()) hash.update(name).update(await readFile(new URL(name, url)));
  }
  const { version } = JSON.parse(await read("../src/components/home/stage/media-version.json"));
  assert.equal(version, hash.digest("hex").slice(0, 8), "重录之后，把 media-version.json 改成这里算出来的值");
  assert.match(homeStage, /\.webp\?v=\$\{media\.version\}/);
  assert.match(stageFilm, /\.mp4\?v=\$\{media\.version\}/);
});

test("the recorded version falls back to the still of the same screen and explains itself", async () => {
  // 动画没下载完时放同一屏的静态画面；两者同是 2:1，切换时才不会有重影
  assert.match(stageFilm, /ready\(still\)\) show\(still\)/);
  const { default: sharp } = await import("sharp");
  for (const name of ["hero", "car", "bridge", "charts", "goal", "contact", "more"]) {
    const { width, height } = await sharp(new URL(`../public/images/home/stage/${name}.webp`, import.meta.url).pathname).metadata();
    assert.equal(width / height, 2, name);
  }
  assert.match(homeStage, /<StageNotice/);
  const notice = await readFile(new URL("../src/components/home/StageNotice.tsx", import.meta.url), "utf8");
  assert.match(notice, /没开显卡加速/);
  assert.match(notice, /data-nosnippet/);
});

test("contact screen reads Lucas contact details from site config", () => {
  assert.match(homeStage, /siteConfig\.links\?\.email/);
  assert.match(homeStage, /linkedin\.com\/in\/lucasyin2002/);
  assert.doesNotMatch(homeStage, /tel:|电话|微信|WECHAT/);
  // The Chinese name appears once, in the footer, so searches for it can find the site.
  assert.equal(homeStage.match(/\{SITE_NAME_WITH_ZH\}/g)?.length, 1);
  assert.doesNotMatch(siteConfigSource, /phone|殷鹏焘|Yinpengtao/);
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
    assert.doesNotMatch(`${homeStage}\n${thinkingLab}`, new RegExp(word), `Found visitor-facing process word: ${word}`);
  }
});

test("thinking lab separates tools from source-backed reading categories", () => {
  assert.match(thinkingLab, /THINKING_CATEGORY_ORDER = \["全部", "AI创作", "思考记录"\]/);
  assert.match(thinkingLab, /function getDisplayCategory/);
  assert.match(thinkingLab, /item\.source === "hosted-tool"/);
  assert.match(thinkingLab, /toolItems/);
  assert.match(thinkingLab, /contentItems/);
  assert.match(thinkingLab, /item\.legacyCategory === "ai"/);
  assert.match(thinkingLab, /item\.legacyCategory === "finance"/);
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
  assert.doesNotMatch(thinkingLab, /new Set\(articles\.map\(getCategory\)\)/);
  assert.doesNotMatch(thinkingLab, /category \|\| "思考记录"/);
  assert.match(thinkingLabContent, /category:\s*"工具"/);
  assert.match(thinkingLabContent, /source:\s*"hosted-tool"/);
  assert.doesNotMatch(thinkingLabContent, /category:\s*"AI 工作流",\s*\n\s*href:\s*"\/tools\/subtitle-workbench"/);
});

test("the phone's opening ball follows the 3D route", async () => {
  const ball = JSON.parse(await read("../src/components/home/stage/hero-ball.json"));
  const hops = poses.heroHops(true);
  assert.equal(ball.duration, `${hops.seconds.toFixed(4)}s`);
  assert.match(ball.image, /^data:image\/webp;base64,/);
  assert.equal(ball.keyframes.match(/translate\(/g).length, hops.moments.length);
});

test("the bouncing ball lands on top of the blocks and never sinks into them", async () => {
  const { Matrix4, Triangle, Vector3 } = await import("three");
  const { BLOCKS } = await import("../scripts/home-stage-collision.mjs");
  const { createBlockGeometries } = await import("../src/components/home/stage/blocks.js");
  const { resolvePose } = await import("../src/components/home/stage/motion.js");
  const geometries = createBlockGeometries(), nearest = new Vector3();
  for (const [label, hops, pose] of [
    ["desktop", poses.heroHops(false), poses.scenePoses(false)[poses.SCENE.hero]],
    ["phone", poses.heroHops(true), poses.scenePoses(true)[poses.SCENE.hero]],
    ["bridge", poses.BRIDGE_HOPS, poses.scenePoses(false)[poses.SCENE.bridge]],
  ]) {
    const placed = resolvePose(pose, BLOCKS, 1), used = new Set();
    for (let t = 0; t < hops.seconds; t += 0.02) used.add(hops.at(t).from);
    const triangles = geometries.flatMap(([name, geometry], n) => {
      if (!used.has(name)) return [];
      const flat = (geometry.index ? geometry.toNonIndexed() : geometry).clone().applyMatrix4(new Matrix4().compose(placed[n].p, placed[n].q, new Vector3(1, 1, 1)));
      const p = flat.attributes.position.array;
      return Array.from({ length: p.length / 9 }, (_, i) => new Triangle(...[0, 3, 6].map((o) => new Vector3().fromArray(p, i * 9 + o))));
    });
    const gap = (hop) => {
      const centre = new Vector3(hop.x, hop.y + hop.sink, 0);
      return Math.min(...triangles.map((triangle) => triangle.closestPointToPoint(centre, nearest).distanceTo(centre))) - 0.42;
    };
    for (let t = 0; t < hops.seconds; t += 0.03) assert.ok(gap(hops.at(t)) > -0.015, `${label} sinks in at ${t.toFixed(2)}s`);
    // 每次落地都真的碰到顶面，不会停在半空
    hops.moments.slice(0, -1).filter((_, i) => i % 12 === 0).forEach((t) => assert.ok(Math.abs(gap(hops.at(t))) < 0.015, `${label} floats at ${t.toFixed(2)}s`));
  }
});

test("blocks never pass through each other, the floor or the wall on the way between screens", async () => {
  const { findClipping, legs, NAMES } = await import("../scripts/home-stage-collision.mjs");
  const routes = JSON.parse(await read("../src/components/home/stage/routes.json"));
  for (const [layout, mobile] of [["desktop", false], ["phone", true]]) {
    for (const leg of legs(mobile)) {
      assert.equal(routes[layout][leg.key].length, NAMES.length);
      // 改了 poses.js 或 motion.js 之后运行 node scripts/plan-home-stage.mjs 重新编排
      assert.deepEqual(findClipping(leg, routes[layout][leg.key], mobile, 60), [], `${layout} ${leg.key}`);
    }
  }
});
