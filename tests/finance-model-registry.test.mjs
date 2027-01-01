import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const registry = JSON.parse(
  await readFile(new URL("../src/lib/finance/model-registry.json", import.meta.url), "utf8")
);

test("finance registry is a direct model list without category metadata", () => {
  assert.equal("categories" in registry, false);
  for (const model of registry.models) {
    assert.equal("categoryId" in model, false, `${model.slug} should not carry category metadata`);
  }
});

test("finance registry contains the approved model routes", () => {
  assert.deepEqual(
    registry.models.map((model) => model.slug).sort(),
    ["budget-dashboard", "chart-maker", "checkmi", "margin-analysis"]
  );
  for (const model of registry.models) {
    assert.match(model.href, model.standalone ? /^\/(?:design|charts)$/ : /^\/(?:checkmi|finance\/[a-z-]+)$/);
    assert.equal(typeof model.summary, "string");
    assert.ok(model.summary.length >= 18, `${model.slug} summary should be visitor-facing`);
    if (model.slug === "checkmi") continue; // 只展示，不公开
    assert.ok(Array.isArray(model.aiGuide.steps), `${model.slug} needs AI guide steps`);
    assert.ok(model.aiGuide.steps.length >= 3, `${model.slug} needs at least three usage steps`);
  }
});

test("finance registry preserves model order as the only browsing structure", () => {
  assert.deepEqual(
    registry.models.map((model) => model.slug),
    ["margin-analysis", "checkmi", "budget-dashboard", "chart-maker"]
  );
});

test("finance models include preview pictures", async () => {
  const { access } = await import("node:fs/promises");

  for (const model of registry.models) {
    assert.match(
      model.previewImage,
      /^\/images\/product-stage\/[a-z-]+\.webp$/,
      `${model.slug} needs a product-stage preview image`
    );
    assert.equal(typeof model.previewAlt, "string", `${model.slug} needs preview alt text`);
    assert.ok(model.previewAlt.length >= 12, `${model.slug} preview alt text should be descriptive`);

    const assetPath = new URL(`../public${model.previewImage}`, import.meta.url);
    await access(assetPath);
  }
});

test("site shell does not force pages wider than the visible viewport", async () => {
  const layout = await readFile(
    new URL("../src/app/layout.tsx", import.meta.url),
    "utf8"
  );

  assert.match(layout, /<main/);
  assert.doesNotMatch(layout, /minWidth:\s*"100vw"/);
});
