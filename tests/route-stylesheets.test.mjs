import test from "node:test";
import assert from "node:assert/strict";
import {
  ROUTE_STYLESHEET_NAMES,
  SITE_STYLESHEETS,
  readProjectText,
  readStylesheet,
} from "./helpers/site-stylesheets.mjs";
import {
  getDisplayCategory,
  resolveThinkingLabView,
  toThinkingLabEntry,
} from "../src/lib/data/thinkingLabView.ts";
import { thinkingLabContent } from "../src/lib/data/thinkingLabContent.ts";

/** Selector lists of every style rule (inside at-rules too), skipping keyframe steps. */
function styleRuleSelectors(css) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [];
  const stack = [];
  let prelude = "";
  for (const char of source) {
    if (char === "{") {
      const head = prelude.trim();
      const insideKeyframes = stack.some((entry) => /^@(-webkit-)?keyframes/.test(entry));
      if (!head.startsWith("@") && !insideKeyframes) selectors.push(head.replace(/\s+/g, " "));
      stack.push(head);
      prelude = "";
    } else if (char === "}") {
      stack.pop();
      prelude = "";
    } else if (char === ";") {
      prelude = "";
    } else {
      prelude += char;
    }
  }
  return selectors;
}

function splitSelectorList(list) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const char of list) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current.trim());
  return parts.filter(Boolean);
}

const classesOf = (selector) => (selector.match(/\.[a-zA-Z_][\w-]*/g) ?? []).map((name) => name.slice(1));

function ownerOf(className) {
  return ROUTE_STYLESHEET_NAMES.find((name) => {
    const { owns, shared = [] } = SITE_STYLESHEETS[name];
    return !shared.includes(className) && owns.some((pattern) => pattern.test(className));
  });
}

// Route-owned rules that stay global on purpose, because a later global rule of
// equal specificity must keep overriding them, which only holds while they load
// before it.
const KEPT_GLOBAL = new Set([
  // The global `:focus-visible` outline.
  ".finance-ai-detail-filter-search",
  ".finance-ai-question-input",
  ".study-cards-textarea",
  // Same element as `.home-shell`, whose mobile `width` must win.
  ".finance-index-shell",
]);

test("each route stylesheet is imported by its own route", async () => {
  for (const name of Object.keys(SITE_STYLESHEETS)) {
    const { path, importedBy } = SITE_STYLESHEETS[name];
    const fileName = path.split("/").at(-1);
    for (const importer of importedBy) {
      const source = await readProjectText(importer);
      assert.match(source, new RegExp(`^import "\\./${fileName.replace(".", "\\.")}";$`, "m"), `${importer} should import ${fileName}`);
    }
  }
});

test("route stylesheet rules are scoped by their own route's classes", async () => {
  for (const name of ROUTE_STYLESHEET_NAMES) {
    for (const list of styleRuleSelectors(await readStylesheet(name))) {
      for (const selector of splitSelectorList(list)) {
        // Scoped by one of this route's classes, so it can only match on this route
        // (it may still reach into a shared component, e.g. a home-only preview override).
        const owners = new Set(classesOf(selector).map(ownerOf).filter(Boolean));
        assert.ok(owners.has(name), `${SITE_STYLESHEETS[name].path}: "${selector}" should be scoped by a ${name} class`);
      }
    }
  }
});

test("globals.css keeps only tokens, base styles and shared shells", async () => {
  for (const list of styleRuleSelectors(await readStylesheet("globals"))) {
    if (KEPT_GLOBAL.has(list)) continue;
    const selectors = splitSelectorList(list);
    const owners = selectors.map((selector) => new Set(classesOf(selector).map(ownerOf).filter(Boolean)));
    const singleRoute = owners.every((set) => set.size === 1) && new Set(owners.flatMap((set) => [...set])).size === 1;
    assert.ok(!singleRoute, `globals.css: "${list}" only styles one route; move it to that route's stylesheet`);
  }
});

test("thinking lab resolves ?category= the way the static page and client agree on", () => {
  const entries = thinkingLabContent.map(toThinkingLabEntry);
  for (const entry of entries) assert.equal("content" in entry, false, "article bodies stay out of the client payload");

  const all = resolveThinkingLabView(entries);
  const articleCount = entries.filter((entry) => entry.source !== "hosted-tool").length;
  assert.equal(all.activeCategory, "全部");
  assert.equal(all.toolsFirst, false);
  assert.equal(all.visibleArticles.length, articleCount);
  assert.equal(all.categories[0].name, "全部");

  for (const { name, count } of all.categories.slice(1)) {
    const view = resolveThinkingLabView(entries, name);
    assert.equal(view.activeCategory, name);
    assert.equal(view.visibleArticles.length, count);
    assert.ok(view.visibleArticles.every((article) => getDisplayCategory(article) === name));
  }

  const tools = resolveThinkingLabView(entries, "工具");
  assert.equal(tools.toolsFirst, true);
  assert.equal(tools.activeCategory, "全部");
  assert.equal(tools.visibleArticles.length, articleCount);

  for (const unknown of ["不存在", "", null, undefined]) {
    const view = resolveThinkingLabView(entries, unknown);
    assert.equal(view.activeCategory, "全部");
    assert.equal(view.toolsFirst, false);
  }
});

test("thinking lab index is prerendered and reads the category in the browser", async () => {
  const page = await readProjectText("src/app/thinking-lab/page.tsx");
  const client = await readProjectText("src/components/thinking/ThinkingLabIndexFromSearchParams.tsx");
  const prepaint = await readProjectText("src/components/thinking/ThinkingLabCategoryPrepaint.tsx");

  assert.doesNotMatch(page, /searchParams/, "reading searchParams on the server makes the page dynamic");
  assert.match(page, /<Suspense\s+fallback=/);
  assert.match(page, /<ThinkingLabCategoryPrepaint \/>/);
  assert.match(client, /^"use client";/);
  assert.match(client, /useSearchParams\(\)/);
  assert.match(prepaint, /document\.currentScript/);
});
