import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const styles = await read("../src/components/sea/Sea.module.css");
const thinkingLab = await read("../src/app/thinking-lab/page.tsx");
const { financeModels } = await import("../src/lib/finance/modelRegistry.ts");
const { thinkingContent } = await import("../src/lib/data/generated/content.ts");
const { SKY_SCRIPT, skyAt } = await import("../src/lib/site/skyHours.ts");
const { createWheelSteps } = await import("../src/lib/site/wheelSteps.ts");
const { creditedAuthor, openingParagraphs } = await import("../src/lib/markdown/opening.ts");

/** 按顺序喂滚轮事件，返回每次走出的步子 */
const roll = (steps, deltas, gap, start = 0) => deltas.map((delta, i) => steps(delta, start + i * gap)).filter(Boolean);
const flick = (sign = 1) => [4, 12, 30, 55, 70, 68, ...Array.from({ length: 70 }, (_, i) => 68 * 0.94 ** i)].map((delta) => delta * sign);

test("one notch of a mouse wheel is one step, either way, and steady turning keeps stepping", () => {
  const steps = createWheelSteps();
  assert.deepEqual(roll(steps, [120], 0), [1]);
  assert.deepEqual(roll(steps, [-120], 0, 1000), [-1]);
  assert.deepEqual(roll(createWheelSteps(), Array(20).fill(100), 100), [1, 1, 1, 1], "两秒里最多走四五步，来得及看");
});

test("one flick on a trackpad is one step, however long it coasts", () => {
  const steps = createWheelSteps();
  assert.deepEqual(roll(steps, flick(), 14), [1]);
  assert.deepEqual(roll(steps, flick(), 14, 1300), [1], "停一下再甩，算第二步");
  assert.deepEqual(roll(steps, flick(-1), 14, 2600), [-1]);
});

test("a second flick during the coasting counts, and a light touch does nothing", () => {
  assert.deepEqual(roll(createWheelSteps(), [...flick().slice(0, 45), ...flick()], 14), [1, 1]);
  assert.deepEqual(roll(createWheelSteps(), [1, 2, 3, 2, 1], 14), []);
});

test("the book opens on real sentences, without headings or Markdown marks", () => {
  const markdown = "## 一\n\n**作者**：某某　｜　来源\n\n---\n\n第一段，有**重点**和[链接](https://example.com)。\n\n- 列表\n\n> 引用\n\n第二段。";
  assert.deepEqual(openingParagraphs(markdown), ["第一段，有重点和链接。", "第二段。"]);
  for (const { title, content } of thinkingContent) {
    const opening = openingParagraphs(content);
    assert.ok(opening.length, `《${title}》的书页是空的`);
    assert.doesNotMatch(opening.join(""), /\*\*|\]\(|^#/, title);
  }
});

test("articles by someone else name their author", () => {
  assert.equal(creditedAuthor("**作者**：Dan Koe　｜　**来源**：x　｜　**体裁**：中文译本"), "译文，作者 Dan Koe");
  assert.equal(creditedAuthor("> **作者：MasterPa** (@x) · 2026年"), "转载，作者 MasterPa");
  assert.equal(creditedAuthor("## 一\n\n老陈是镇上最后一个摆渡人。"), undefined);
});

test("tools and articles are two labelled groups", () => {
  assert.match(thinkingLab, /label: "工具"[\s\S]*kind: "screen"[\s\S]*label: "文章"[\s\S]*kind: "book"/);
});

test("model names and lines fit the column beside the sun and moon", () => {
  for (const { slug, title, card } of financeModels) {
    assert.ok((card.name ?? title).length <= 9, `${slug} 的名字太长`);
    assert.match(card.line, /。$/, slug);
    assert.ok(card.line.length <= 26, `${slug} 的说明太长`);
  }
});

test("lines wrap after punctuation without keep-all, which lets text run off the screen in Safari", () => {
  assert.doesNotMatch(styles, /keep-all/);
  assert.match(styles, /\.clause \{\s*display: inline-block;/);
});

test("pictures have the shape of the screen, so no title or chart is squeezed", async () => {
  const pictures = [...financeModels.map((model) => model.previewImage), ...[...thinkingLab.matchAll(/picture: "([^"]+)"/g)].map((match) => match[1])];
  assert.equal(pictures.length, 6);
  const frame = Number(styles.match(/aspect-ratio: (1\.\d+);/)[1]);
  await Promise.all(pictures.map(async (picture) => {
    const { width, height } = await sharp(new URL(`../public${picture}`, import.meta.url).pathname).metadata();
    assert.ok(Math.abs(width / height - frame) < 0.01, `${picture} 要和屏幕同比例，现在是 ${width}x${height}`);
    assert.ok(width >= 1400, `${picture} 在大屏上会糊`);
  }));
});

test("the sky follows Beijing time for every visitor, and the script that runs before the first paint agrees", () => {
  const expected = (hour) => (hour < 5 || hour >= 19 ? "night" : hour < 8 ? "dawn" : hour < 17 ? "day" : "dusk");
  for (let hour = 0; hour < 24; hour++) for (const minute of ["00", "59"]) {
    const now = Date.parse(`2027-07-01T${String(hour).padStart(2, "0")}:${minute}:00+08:00`);
    assert.equal(skyAt(now), expected(hour), `${hour}:${minute}`);
    const scene = { dataset: {} };
    class Clock extends Date { constructor(at) { super(at); } static now() { return now; } }
    new Function("Date", "document", SKY_SCRIPT)(Clock, { currentScript: { parentElement: scene } });
    assert.equal(scene.dataset.sky, expected(hour), `script at ${hour}:${minute}`);
  }
});

test("the unpublished model leaves nothing behind but its picture and one sentence", async () => {
  const page = await read("../src/app/checkmi/page.tsx");
  assert.match(page, /暂不公开发布/);
  assert.match(page, /index: false/);
  assert.doesNotMatch(page, /<(a|Link|SiteBar|ModelNav|button|input)\b/);
  await assert.rejects(readFile(new URL("../public/checkmi/index.html", import.meta.url)));
  const model = financeModels.find(({ slug }) => slug === "checkmi");
  assert.equal(model.noindex, true);
  assert.equal(model.aiGuide, undefined);
  const { default: sitemap } = await import("../src/app/sitemap.ts");
  const { buildLlmsTxt } = await import("../src/lib/site/llmsTxt.ts");
  assert.ok(!sitemap().some(({ url }) => url.includes("/checkmi")));
  assert.doesNotMatch(buildLlmsTxt(), /checkmi/);
});
