import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(target) : [target];
  }));
  return nested.flat();
}

async function readPngSize(relativePath) {
  const image = await readFile(path.join(root, relativePath));
  assert.equal(image.subarray(1, 4).toString("ascii"), "PNG", `${relativePath} must be a PNG`);
  return {
    width: image.readUInt32BE(16),
    height: image.readUInt32BE(20),
  };
}

test("page metadata relies on the root brand suffix and publishes one explicit social image", async () => {
  const appFiles = await listFiles(path.join(root, "src/app"));
  const pageFiles = appFiles.filter((file) => file.endsWith("/page.tsx"));

  for (const file of pageFiles) {
    const source = await readFile(file, "utf8");
    const titleLiterals = [...source.matchAll(/title:\s*["'`](.*?)["'`]/g)].map((match) => match[1]);
    for (const title of titleLiterals) {
      assert.doesNotMatch(title, /Lucas Yin/, `${path.relative(root, file)} duplicates the root title suffix`);
    }
  }

  const layout = await readFile(path.join(root, "src/app/layout.tsx"), "utf8");
  assert.match(layout, /template:\s*"%s \| Lucas Yin"/);
  assert.match(layout, /url:\s*"\/images\/og\/lucas-yin-financial-modeling-ai\.png"/);
  assert.match(layout, /width:\s*1200/);
  assert.match(layout, /height:\s*630/);
  assert.match(layout, /twitter:[\s\S]*images:/);
  assert.deepEqual(await readPngSize("public/images/og/lucas-yin-financial-modeling-ai.png"), {
    width: 1200,
    height: 630,
  });
});

test("sitemap omits unreliable modification dates instead of stamping every build", async () => {
  const sitemap = await readFile(path.join(root, "src/app/sitemap.ts"), "utf8");
  assert.doesNotMatch(sitemap, /lastModified:\s*new Date\(\)/);
  assert.doesNotMatch(sitemap, /:\s*new Date\(\)/);
  assert.match(sitemap, /item\.date\s*\?/);
  assert.doesNotMatch(
    sitemap,
    /url:\s*`\$\{BASE_URL\}\/finance\/finance-ai-assistant`,/,
    "the finance AI route already comes from financeContent",
  );
});

test("manifest uses dedicated safe-area maskable icons", async () => {
  const manifest = await readFile(path.join(root, "src/app/manifest.ts"), "utf8");
  assert.match(manifest, /site-icon-maskable-192\.png/);
  assert.match(manifest, /site-icon-maskable-512\.png/);
  assert.doesNotMatch(manifest, /site-icon-192\.png[\s\S]{0,160}purpose:\s*"maskable"/);
  assert.doesNotMatch(manifest, /site-icon-512\.png[\s\S]{0,160}purpose:\s*"maskable"/);
  assert.deepEqual(await readPngSize("public/site-icon-maskable-192.png"), { width: 192, height: 192 });
  assert.deepEqual(await readPngSize("public/site-icon-maskable-512.png"), { width: 512, height: 512 });
});

test("sitemap lists the trailing-slash URLs the site serves, so crawlers never hit a redirect", async () => {
  const { default: sitemap } = await import("../src/app/sitemap.ts");
  const { SITE_URL } = await import("../src/lib/site/config.ts");
  const nextConfig = await readFile(path.join(root, "next.config.ts"), "utf8");
  assert.match(nextConfig, /trailingSlash:\s*true/);
  for (const { url } of sitemap()) {
    assert.ok(url === SITE_URL || url.endsWith("/"), `${url} would 308-redirect`);
  }
});

test("every indexable page declares a canonical URL", async () => {
  const appFiles = await listFiles(path.join(root, "src/app"));
  for (const file of appFiles.filter((candidate) => candidate.endsWith("/page.tsx"))) {
    const source = await readFile(file, "utf8");
    const relative = path.relative(root, file);
    const noindex = /index:\s*false/.test(source);
    const redirects = /\bredirect\(/.test(source);
    if (noindex || redirects) continue;
    assert.match(source, /canonical:/, `${relative} needs alternates.canonical`);
  }
});

test("structured data describes the site, its author and each article", async () => {
  const { homeJsonLd, articleJsonLd, serializeJsonLd } = await import("../src/lib/site/structuredData.ts");
  const home = homeJsonLd();
  const types = home["@graph"].map((node) => node["@type"]);
  assert.deepEqual(types.sort(), ["Person", "WebSite"]);
  const person = home["@graph"].find((node) => node["@type"] === "Person");
  assert.equal(person.name, "Lucas Yin");
  assert.equal(person.alternateName, "殷鹏焘");

  const article = articleJsonLd({ title: "标题", description: "</script><b>", href: "/thinking-lab/demo", date: "2026-01-02" });
  assert.equal(article["@type"], "BlogPosting");
  assert.match(article.url, /\/thinking-lab\/demo\/$/);
  assert.equal(article.datePublished, "2026-01-02");
  assert.doesNotMatch(serializeJsonLd(article), /<\/script>/i, "JSON-LD must not be able to close its script tag");

  const homePage = await readFile(path.join(root, "src/app/page.tsx"), "utf8");
  const articlePage = await readFile(path.join(root, "src/app/thinking-lab/[slug]/page.tsx"), "utf8");
  assert.match(homePage, /<JsonLd data=\{homeJsonLd\(\)\}/);
  assert.match(articlePage, /<JsonLd data=\{articleJsonLd\(article\)\}/);
});

test("llms.txt maps every indexable finance model and article for AI answer engines", async () => {
  const { buildLlmsTxt } = await import("../src/lib/site/llmsTxt.ts");
  const { financeContent, thinkingContent } = await import("../src/lib/data/generated/content.ts");
  const { isIndexableFinanceHref } = await import("../src/lib/finance/modelRegistry.ts");
  const { sitePageUrl } = await import("../src/lib/site/config.ts");
  const text = buildLlmsTxt();
  assert.match(text, /^# Lucas Yin\n\n> /);
  for (const item of [...financeContent.filter((item) => isIndexableFinanceHref(item.href)), ...thinkingContent]) {
    assert.ok(text.includes(`(${sitePageUrl(item.href)})`), `${item.slug} should be in llms.txt`);
  }
  const route = await readFile(path.join(root, "src/app/llms.txt/route.ts"), "utf8");
  assert.match(route, /dynamic\s*=\s*"force-static"/);
});

test("standalone model pages carry the search metadata the Next pages get from the layout", async () => {
  const { models } = JSON.parse(await readFile(path.join(root, "src/lib/finance/model-registry.json"), "utf8"));
  for (const model of models.filter((item) => item.standalone && !item.noindex)) {
    const html = await readFile(path.join(root, "public", model.href, "index.html"), "utf8");
    const head = html.slice(0, html.indexOf("<style>"));
    assert.ok(head.includes(`<link rel="canonical" href="https://yinpengtao.cn${model.href}/">`), `${model.href} canonical`);
    assert.ok(head.includes(`<meta name="description" content="${model.summary}">`), `${model.href} description`);
    assert.ok(head.includes(`<meta name="dateUpdate" content="${model.date}">`), `${model.href} dateUpdate`);
    assert.match(head, /application\/ld\+json/);
  }
});

test("dateUpdate uses the newest real content date and is omitted without one", async () => {
  const { dateUpdateMeta } = await import("../src/lib/site/structuredData.ts");
  assert.deepEqual(dateUpdateMeta("2026-01-01", undefined, "2026-12-22", "2026-06-02"), { dateUpdate: "2026-12-22" });
  assert.deepEqual(dateUpdateMeta(undefined), {});
});
