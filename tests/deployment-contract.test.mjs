import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

test("Vercel is the only supported production build target", async () => {
  const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  const nextConfig = await readFile(path.join(root, "next.config.ts"), "utf8");
  const readme = await readFile(path.join(root, "README.md"), "utf8");

  assert.equal(packageJson.scripts["build:static"], undefined);
  assert.doesNotMatch(nextConfig, /STATIC_EXPORT|output:\s*"export"/);
  assert.match(readme, /Vercel 是唯一受支持的生产目标/);
  assert.match(readme, /GitHub Pages[^\n]*遗留发布面/);
  assert.doesNotMatch(readme, /npm run build:static|STATIC_EXPORT=true/);
});

test("the site has no API routes left and documents no AI keys", async () => {
  const readme = await readFile(path.join(root, "README.md"), "utf8");
  const envExample = await readFile(path.join(root, ".env.example"), "utf8");
  await assert.rejects(readdir(path.join(root, "src/app/api")), /ENOENT/);
  assert.doesNotMatch(`${readme}\n${envExample}`, /CHAT_API_KEY|AI_PRIMARY|DEEPSEEK|UPSTASH/);
});

test("patched Next, Sharp and DOMPurify versions are pinned", async () => {
  const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  assert.equal(packageJson.dependencies.next, "16.5.1");
  assert.equal(packageJson.dependencies.sharp, "0.35.6");
  assert.equal(packageJson.dependencies.dompurify, "3.5.1");
  assert.equal(packageJson.devDependencies["eslint-config-next"], packageJson.dependencies.next);
  assert.equal(packageJson.overrides.sharp, packageJson.dependencies.sharp);
});
