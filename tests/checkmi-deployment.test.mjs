import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { withoutModelNav } from "../scripts/add-model-nav.mjs";
import config from "../next.config.ts";
import sitemap from "../src/app/sitemap.ts";
import { financeModels } from "../src/lib/finance/modelRegistry.ts";
import { buildLlmsTxt } from "../src/lib/site/llmsTxt.ts";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

test("checkmi is a standalone model library entry with scoped interface access and no indexing", async () => {
  const rewrites = await config.rewrites();
  assert.deepEqual(rewrites.find((rule) => rule.source === "/checkmi/"), {
    source: "/checkmi/", destination: "/checkmi/index.html",
  });
  assert.equal(config.trailingSlash, true);
  const rules = await config.headers();
  const scoped = rules.find((rule) => rule.source === "/checkmi/:path*");
  const global = rules.find((rule) => rule.source === "/:path*");
  assert.ok(rules.indexOf(scoped) > rules.indexOf(global));
  const csp = (rule) => rule.headers.find((header) => header.key === "Content-Security-Policy").value;
  assert.match(csp(scoped), /connect-src 'self' https:/);
  assert.match(csp(global), /connect-src 'self';/);
  assert.match(csp(scoped), /frame-ancestors 'none'/);
  assert.match(scoped.headers.find((header) => header.key === "X-Robots-Tag").value, /noindex/);
  const model = financeModels.find((item) => item.href === "/checkmi");
  assert.equal(model.standalone, true);
  assert.equal(model.noindex, true);
  assert.ok(!sitemap().some((entry) => entry.url.includes("/checkmi")), "noindex pages stay out of the sitemap");
  assert.doesNotMatch(buildLlmsTxt(), /\/checkmi\b/, "noindex pages stay out of llms.txt");
});

test("checkmi release contains matching assets, downloadable template and business document", async () => {
  const release = JSON.parse(await read("docs/checkmi-release.json"));
  assert.equal(release.basePath, "/checkmi/");
  assert.match(release.sourceCommit, /^[a-f0-9]{40}$/);
  for (const file of release.files) {
    const published = await readFile(new URL(`../public/checkmi/${file.file}`, import.meta.url));
    // The site adds its model navigation to the upstream page.
    const data = file.file === "index.html" ? Buffer.from(withoutModelNav(published.toString("utf8"))) : published;
    assert.equal(data.length, file.bytes);
    assert.equal(createHash("sha256").update(data).digest("hex"), file.sha256, file.file);
  }
  const html = await read("public/checkmi/index.html");
  const paths = [...html.matchAll(/(?:src|href)="(\/checkmi\/[^"?#]+)"/g)].map((match) => match[1].slice("/checkmi/".length));
  assert.ok(paths.some((file) => file.endsWith(".js")));
  assert.ok(paths.some((file) => file.endsWith(".css")));
  for (const file of paths) assert.ok(release.files.some((entry) => entry.file === file));
  // Secondary views and import controls are lazy chunks, so their contract spans
  // the complete validated release rather than only the initial entry module.
  const bundle = (await Promise.all(release.files
    .filter((file) => file.file.endsWith(".js"))
    .map((file) => read(`public/checkmi/${file.file}`)))).join("\n");
  for (const text of ["海外损益", "版本比较", "损益明细", "科目与数据", "导入 Excel", "下载示例总表"]) {
    assert.ok(bundle.includes(text), text);
  }
  // Removed upstream on 2026-12-18: Mapping generation and project files.
  assert.ok(!bundle.includes("基础数据生成损益"));
  assert.ok(!bundle.includes("下载项目"));
  assert.ok(bundle.includes("./templates/车型损益表_空白公式模板.xlsx"));
  assert.ok(bundle.includes("./业务逻辑说明.md"));
  const template = await readFile(new URL("../public/checkmi/templates/经营测算_标准底表.xlsx", import.meta.url));
  // Keep the old workbook artifact compatible without advertising a new-plan path.
  assert.ok(release.files.some(file => file.file === "templates/经营测算_标准底表.xlsx"));
  assert.equal(template.subarray(0, 2).toString(), "PK");
  const pnlPath = "templates/车型损益表_空白公式模板.xlsx";
  assert.ok(release.files.some(file => file.file === pnlPath));
  const pnl = await readFile(new URL(`../public/checkmi/${pnlPath}`, import.meta.url));
  assert.equal(pnl.subarray(0, 2).toString(), "PK");
  const businessRules = await read("public/checkmi/业务逻辑说明.md");
  assert.match(businessRules, /科目与数据/);
  assert.match(businessRules, /## 11\. 海外损益/);
  assert.match(businessRules, /国内的修改只在本次页面会话中有效/);
  assert.match(businessRules, /总额分摊/);
});

test("checkmi publishes lazy Excel-export imports alongside the entry bundle", async () => {
  const release = JSON.parse(await read("docs/checkmi-release.json"));
  const files = new Set(release.files.map(entry => entry.file));
  let dynamicImports = 0;
  for (const file of files) {
    if (!file.endsWith(".js")) continue;
    const code = await read(`public/checkmi/${file}`);
    for (const match of code.matchAll(/import\(["'`](\.\/[\p{L}\p{N}._-]+\.js)["'`]\)/gu)) {
      dynamicImports++;
      assert.ok(files.has(`assets/${match[1].slice(2)}`), `Unpublished dynamic import in ${file}: ${match[1]}`);
    }
  }
  assert.ok(dynamicImports > 0, "Excel generation remains lazy-loaded");
});
