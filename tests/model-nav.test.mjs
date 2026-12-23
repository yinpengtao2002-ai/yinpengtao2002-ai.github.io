import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { MODEL_NAV_PAGES, withModelNav, withoutModelNav } from "../scripts/add-model-nav.mjs";
import { financeModels } from "../src/lib/finance/modelRegistry.ts";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const nav = await read("public/model-nav.js");

test("the model navigation lists every model in the library under its own name", () => {
  const block = nav.slice(nav.indexOf("const MODELS"), nav.indexOf("];"));
  const listed = [...block.matchAll(/href: "([^"]+)", label: "[^"]+", title: "([^"]+)"/g)].map(([, href, title]) => `${href} ${title}`);
  assert.deepEqual(listed.sort(), financeModels.map((model) => `${model.href}/ ${model.title}`).sort());
});

test("every model page loads the navigation exactly once", async () => {
  for (const name of MODEL_NAV_PAGES) {
    const html = await read(`public/${name}/index.html`);
    assert.equal(html.split("/model-nav.js").length - 1, 1, name);
    assert.equal(withModelNav(html), html, `${name}: run node scripts/add-model-nav.mjs`);
    assert.doesNotMatch(withoutModelNav(html), /model-nav/);
  }
  assert.match(await read("src/app/finance/margin-analysis/page.tsx"), /<ModelNav \/>/);
  // 整份替换页面之后，构建时会自动补上
  assert.match(JSON.parse(await read("package.json")).scripts.prebuild, /add-model-nav\.mjs/);
  const own = financeModels.filter((model) => model.standalone).map((model) => model.href.slice(1));
  assert.deepEqual([...MODEL_NAV_PAGES].sort(), own.sort());
});
