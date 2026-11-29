import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../", import.meta.url));
const generated = "src/lib/data/generated/content.ts";

async function mockNotionFetch(input, options) {
  const path = new URL(input).pathname;
  if (path === "/v1/databases/articles") {
    const sources = process.env.MOCK_MULTIPLE ? ["archive", "published"] : ["published"];
    return Response.json({ data_sources: sources.map((id) => ({ id })) });
  }
  if (path === "/v1/data_sources/published/query") {
    const query = JSON.parse(options.body);
    if (!query.filter?.checkbox?.equals || query.filter.property !== "已发布") throw new Error("Missing publication filter");
    const second = query.start_cursor === "page-two";
    const id = second ? "222222222222" : "111111111111";
    const page = { id, created_time: "2026-01-01", properties: { 名称: { title: [{ plain_text: "文章" + id }] } } };
    return Response.json({ results: [page], has_more: !second, next_cursor: second ? null : "page-two" });
  }
  if (path.startsWith("/v1/blocks/")) return Response.json({ results: [], next_cursor: null });
  return Response.json({ object: "error", code: "object_not_found", message: "Missing data source" }, { status: 404 });
}

test("Notion sync selects and paginates published data sources and preserves cached files on failure", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "notion-sync-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "src/lib/finance"), { recursive: true });
  await mkdir(join(root, "src/lib/data/generated"), { recursive: true });
  await cp(join(project, "src/lib/finance/model-registry.json"), join(root, "src/lib/finance/model-registry.json"));
  await cp(join(project, generated), join(root, generated));

  function generate(settings) {
    return spawnSync(process.execPath, [
      "-e", `globalThis.fetch = ${mockNotionFetch.toString()}; require(process.argv[1]);`,
      join(project, "scripts/generate-content.js"),
    ], { cwd: root, encoding: "utf8", env: settings });
  }

  const oldContent = await readFile(join(root, generated), "utf8");
  assert.equal(generate({}).status, 0);
  assert.equal(await readFile(join(root, generated), "utf8"), oldContent);

  const settings = { NOTION_TOKEN: "test", NOTION_AI_DATABASE_ID: "articles" };
  const ambiguous = generate({ ...settings, MOCK_MULTIPLE: "1" });
  assert.equal(ambiguous.status, 1);
  assert.match(ambiguous.stderr, /Set NOTION_AI_DATA_SOURCE_ID/);
  assert.equal(await readFile(join(root, generated), "utf8"), oldContent);

  for (const config of [settings, { ...settings, MOCK_MULTIPLE: "1", NOTION_AI_DATA_SOURCE_ID: "published" }]) {
    const result = generate(config);
    assert.equal(result.status, 0, result.stderr);
    const content = await readFile(join(root, generated), "utf8");
    assert.match(content, /文章111111111111/);
    assert.match(content, /文章222222222222/);
    assert.match(content, /gold-stock-selloff-iran-war-2026/);
  }

  const beforeFailure = await readFile(join(root, generated), "utf8");
  const failed = generate({ NOTION_TOKEN: "test", NOTION_AI_DATA_SOURCE_ID: "missing" });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Notion ai sync failed/);
  assert.equal(await readFile(join(root, generated), "utf8"), beforeFailure);
});
