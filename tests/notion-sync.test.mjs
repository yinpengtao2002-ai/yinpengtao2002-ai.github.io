import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../", import.meta.url));
const generated = "src/lib/data/generated/content.ts";

function thinkingItems(content) {
  return JSON.parse(content.split("export const thinkingContent: ContentItem[] = ")[1].split(";\n\nexport function")[0]);
}

async function mockNotionFetch(input, options) {
  const path = new URL(input).pathname;
  if (path === "/v1/databases/articles") {
    const sources = process.env.MOCK_MULTIPLE ? ["archive", "published"] : ["published"];
    return Response.json({ data_sources: sources.map((id) => ({ id })) });
  }
  if (path === "/v1/data_sources/published/query") {
    const query = JSON.parse(options.body);
    if (!query.filter?.checkbox?.equals || query.filter.property !== "已发布") throw new Error("Missing publication filter");
    if (process.env.MOCK_EMPTY) return Response.json({ results: [], has_more: false, next_cursor: null });
    const second = query.start_cursor === "page-two";
    const id = second ? "355e349d753a" : "111111111111";
    const page = { id, created_time: "2026-01-01", properties: { 名称: { title: [{ plain_text: second ? "月光渡口" : "文章" + id }] } } };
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
    const list = thinkingItems(content);
    const fiction = list.find((item) => item.slug === "moonlight-ferry");
    assert.equal(fiction?.legacyCategory, "ai");
    for (const cached of thinkingItems(oldContent).filter((item) => item.legacyCategory !== "ai")) {
      assert.ok(list.some((item) => item.slug === cached.slug));
    }
  }

  const beforeFailure = await readFile(join(root, generated), "utf8");
  const failed = generate({ NOTION_TOKEN: "test", NOTION_AI_DATA_SOURCE_ID: "missing" });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Notion ai sync failed/);
  assert.equal(await readFile(join(root, generated), "utf8"), beforeFailure);

  const empty = generate({ NOTION_TOKEN: "test", NOTION_FINANCE_DATA_SOURCE_ID: "published", NOTION_AI_DATA_SOURCE_ID: "published", MOCK_EMPTY: "1" });
  assert.equal(empty.status, 0, empty.stderr);
  assert.match(await readFile(join(root, generated), "utf8"), /export const thinkingContent: ContentItem\[\] = \[\];/);
  assert.equal(generate({}).status, 0);
  assert.match(await readFile(join(root, generated), "utf8"), /export const thinkingContent: ContentItem\[\] = \[\];/);
});

test("article and deployment-only commits preserve unrelated staged files", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "notion-deploy-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const work = join(root, "workspace");
  await mkdir(work);
  function run(command, args, settings = {}) {
    const result = spawnSync(command, args, {
      cwd: work, encoding: "utf8", env: {
        PATH: process.env.PATH, HOME: root,
        GIT_CONFIG_NOSYSTEM: "1", ...settings,
      },
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  const git = (...args) => run("git", args);
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.invalid");
  git("init", "-q", "--bare", join(root, "origin.git"));
  git("remote", "add", "origin", join(root, "origin.git"));
  await mkdir(join(work, "src/lib/data/generated"), { recursive: true });
  await writeFile(join(work, generated), "previous");
  await writeFile(join(work, "package.json"), JSON.stringify({ scripts: { gen: "node gen.cjs" } }));
  await writeFile(join(work, "gen.cjs"), `require("node:fs").writeFileSync(${JSON.stringify(generated)}, "published");`);
  git("add", ".");
  git("commit", "-qm", "initial");
  await writeFile(join(work, "draft.txt"), "staged draft");
  git("add", "draft.txt");

  function sync(settings) {
    run(process.execPath, [join(project, "scripts/sync-notion-content.mjs"), "--deploy"], settings);
    assert.equal(git("diff", "--cached", "--name-only"), "draft.txt");
    assert.equal(git("rev-parse", "origin/main"), git("rev-parse", "HEAD"));
    return git("diff", "--name-only", "HEAD^", "HEAD");
  }
  assert.equal(sync({ NOTION_TOKEN: "fixture", NOTION_FINANCE_DATA_SOURCE_ID: "published" }), generated);
  assert.equal(sync({}), "");
});
