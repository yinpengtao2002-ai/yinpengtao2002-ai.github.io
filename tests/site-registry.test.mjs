import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const {
  DEFAULT_ROUTE_CHROME,
  ROUTE_CHROME_RULES,
  getRouteChrome,
  getRouteChromeRule,
} = await import("../src/lib/site/route-chrome.ts");
const { SITE_URL, siteUrl, sitePageUrl } = await import("../src/lib/site/config.ts");
const { withoutTrailingSlash } = await import("../src/lib/site/paths.ts");
const { default: sitemap } = await import("../src/app/sitemap.ts");
const { financeModels } = await import("../src/lib/finance/modelRegistry.ts");
const { hostedToolContent, thinkingLabContent } = await import(
  "../src/lib/data/thinkingLabContent.ts"
);

const root = path.resolve(new URL("..", import.meta.url).pathname);

async function listSourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) return listSourceFiles(target);
    return /\.(?:ts|tsx|js|mjs)$/.test(entry.name) ? [target] : [];
  }));
  return nested.flat();
}

const chromeOf = (pathname) => ({ ...getRouteChrome(pathname) });

test("pages get the decorations and the opening fade by default", () => {
  for (const pathname of ["/thinking-lab/moonlight-ferry/", "/thinking-lab/moonlight-ferry", "/unknown/"]) {
    assert.deepEqual(chromeOf(pathname), { decorations: true, transition: true }, pathname);
  }
  assert.deepEqual({ ...DEFAULT_ROUTE_CHROME }, { decorations: true, transition: true });
});

test("the homepage stage and the sea pages bring their own scene and entrance", () => {
  for (const pathname of ["/", undefined, null, "", "/finance/", "/finance", "/thinking-lab/", "/thinking-lab", "/checkmi/"]) {
    assert.deepEqual(chromeOf(pathname), { decorations: false, transition: false }, String(pathname));
  }
});

test("full-screen workbenches and immersive apps stay free of decorations", () => {
  for (const pathname of ["/finance/margin-analysis", "/finance/margin-analysis/", "/tools/goalkeeper-landscape/", "/tools/subtitle-workbench/"]) {
    assert.deepEqual(chromeOf(pathname), { decorations: false, transition: true }, pathname);
  }
  // Prefixes match the raw pathname, so routes that extend a prefix share its chrome.
  assert.equal(chromeOf("/tools/goalkeeper-landscape-lab/").decorations, false);
});

test("every route chrome rule is reachable and named", () => {
  const names = ROUTE_CHROME_RULES.map((rule) => rule.name);
  assert.equal(new Set(names).size, names.length, "rule names should be unique");
  for (const rule of ROUTE_CHROME_RULES) {
    const sample = "exact" in rule ? rule.exact : `${rule.prefixes[0]}/`;
    assert.equal(getRouteChromeRule(sample)?.name, rule.name, `${rule.name} should win for ${sample}`);
  }
});

test("the shell and the page transition read the registry instead of keeping their own path lists", async () => {
  for (const file of ["src/components/ClientShell.tsx", "src/components/layout/PageTransition.tsx"]) {
    const source = await readFile(path.join(root, file), "utf8");
    assert.match(source, /getRouteChrome\(/, file);
    assert.doesNotMatch(source, /["'`]\/(?:finance|tools|thinking-lab)/, file);
  }
});

test("private and internal routes stay out of the route registry and the sitemap", async () => {
  const registrySource = await readFile(path.join(root, "src/lib/site/route-chrome.ts"), "utf8");
  assert.doesNotMatch(registrySource, /goalkeeper-landscape-lab/);

  const urls = sitemap().map((entry) => entry.url);
  for (const hidden of ["goalkeeper-landscape-lab", "/tools/finance-ai-assistant"]) {
    assert.equal(urls.some((url) => url.includes(hidden)), false, `sitemap should not list ${hidden}`);
  }
});

test("sitemap is derived from the model registry, the tool catalog and published articles", () => {
  const entries = sitemap();
  const urls = entries.map((entry) => entry.url);

  assert.equal(new Set(urls).size, urls.length, "sitemap URLs should be unique");
  assert.equal(urls[0], SITE_URL);
  for (const pathname of ["/finance", "/thinking-lab"]) {
    assert.ok(urls.includes(`${SITE_URL}${pathname}/`), `${pathname} should be listed`);
  }
  for (const model of financeModels) {
    assert.equal(urls.includes(`${SITE_URL}${model.href}/`), !model.noindex, `${model.slug} sitemap listing`);
  }
  for (const tool of hostedToolContent) {
    const entry = entries.find((candidate) => candidate.url === `${SITE_URL}${tool.href}/`);
    if (tool.slug === "subtitle-workbench") {
      assert.equal(entry, undefined, "the subtitle workbench route only redirects off-site");
      continue;
    }
    assert.ok(entry, `${tool.slug} should be listed`);
    assert.equal(entry.priority, 0.7);
  }
  for (const article of thinkingLabContent.filter((item) => item.href.startsWith("/thinking-lab/"))) {
    assert.ok(urls.includes(`${SITE_URL}${article.href}/`), `${article.slug} should be listed`);
  }
  for (const entry of entries) {
    assert.ok(!("lastModified" in entry) || entry.lastModified instanceof Date, `${entry.url} should not stamp build time`);
  }
});

test("the production origin is defined once", async () => {
  assert.equal(siteUrl("/"), SITE_URL);
  assert.equal(siteUrl("/finance"), `${SITE_URL}/finance`);
  assert.equal(siteUrl("finance"), `${SITE_URL}/finance`);
  assert.equal(sitePageUrl("/"), SITE_URL);
  assert.equal(sitePageUrl("/finance"), `${SITE_URL}/finance/`);
  assert.equal(sitePageUrl("/finance/"), `${SITE_URL}/finance/`);

  const files = await listSourceFiles(path.join(root, "src"));
  const offenders = [];
  for (const file of files) {
    const relative = path.relative(root, file);
    if (relative === path.join("src", "lib", "site", "config.ts") || relative.includes(`${path.sep}generated${path.sep}`)) continue;
    const source = await readFile(file, "utf8");
    if (source.includes("https://yinpengtao.cn")) offenders.push(relative);
  }
  assert.deepEqual(offenders, [], "use SITE_URL / siteUrl() from src/lib/site/config.ts");
});

test("trailing slash normalization keeps the root", () => {
  assert.equal(withoutTrailingSlash("/"), "/");
  assert.equal(withoutTrailingSlash("/finance/"), "/finance");
  assert.equal(withoutTrailingSlash("/finance"), "/finance");
  assert.equal(withoutTrailingSlash("//"), "/");
});

test("retired finance models redirect to the model library and leave no links behind", async () => {
  const nextConfig = await readFile(path.join(root, "next.config.ts"), "utf8");
  const live = await Promise.all(["src/components/home/HomeStage.tsx", "src/lib/data/generated/content.ts"]
    .map((file) => readFile(path.join(root, file), "utf8")));
  for (const slug of ["business-analysis", "monthly-trend", "profit-structure", "sensitivity-analysis", "finance-ai-assistant"]) {
    assert.ok(nextConfig.includes(`"/finance/${slug}"`), `${slug} should redirect`);
    for (const source of live) assert.equal(source.includes(`/finance/${slug}`), false, `${slug} should not be linked`);
  }
});
