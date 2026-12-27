import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readProjectFile(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("global security headers are configured in Next", async () => {
  const nextConfig = await readProjectFile("next.config.ts");

  assert.match(nextConfig, /async headers\(\)/);
  assert.match(nextConfig, /Content-Security-Policy/);
  assert.match(nextConfig, /default-src 'self'/);
  assert.match(nextConfig, /frame-ancestors 'none'/);
  assert.match(nextConfig, /X-Frame-Options/);
  assert.match(nextConfig, /DENY/);
  assert.match(nextConfig, /X-Content-Type-Options/);
  assert.match(nextConfig, /nosniff/);
  assert.match(nextConfig, /Referrer-Policy/);
  assert.match(nextConfig, /Permissions-Policy/);
});

test("document policies allow WASM tool navigation while still blocking JavaScript eval", async () => {
  const { default: nextConfig } = await import("../next.config.ts");
  const headerRules = await nextConfig.headers();
  const globalRuleIndex = headerRules.findIndex((rule) => rule.source === "/:path*");
  const goalkeeperRuleIndex = headerRules.findIndex(
    (rule) => rule.source === "/tools/goalkeeper-landscape/:path*",
  );
  const globalRule = headerRules[globalRuleIndex];
  const goalkeeperRule = headerRules[goalkeeperRuleIndex];

  assert.ok(globalRule, "global security header rule should exist");
  assert.ok(goalkeeperRule, "goalkeeper should have a route-specific security header rule");
  assert.ok(
    goalkeeperRuleIndex > globalRuleIndex,
    "goalkeeper security headers should override the matching global rule",
  );

  const globalCsp = globalRule.headers.find((header) => header.key === "Content-Security-Policy")?.value;
  const goalkeeperCsp = goalkeeperRule.headers.find(
    (header) => header.key === "Content-Security-Policy",
  )?.value;

  assert.ok(globalCsp, "global CSP should be configured");
  assert.ok(goalkeeperCsp, "goalkeeper CSP should be configured");
  assert.match(globalCsp, /script-src [^;]*'wasm-unsafe-eval'/);
  assert.doesNotMatch(globalCsp, /script-src [^;]*\s'unsafe-eval'(?:\s|;)/);
  assert.match(goalkeeperCsp, /script-src [^;]*'wasm-unsafe-eval'/);
  assert.doesNotMatch(goalkeeperCsp, /script-src [^;]*\s'unsafe-eval'(?:\s|;)/);
  assert.match(goalkeeperCsp, /script-src-attr 'none'/);
  assert.equal(
    goalkeeperRule.headers.find((header) => header.key === "X-Frame-Options")?.value,
    "DENY",
  );
});

test("local development CSP does not upgrade same-origin API fetches to HTTPS", async () => {
  const nextConfig = await readProjectFile("next.config.ts");

  assert.match(nextConfig, /shouldUpgradeInsecureRequests/);
  assert.match(nextConfig, /process\.env\.NODE_ENV\s*===\s*"production"/);
  assert.match(nextConfig, /upgradeInsecureRequestsDirective/);
});

test("same-origin static finance tools remain embeddable by their finance pages", async () => {
  const nextConfig = await readProjectFile("next.config.ts");

  assert.match(nextConfig, /sameOriginFrameContentSecurityPolicy/);
  assert.match(nextConfig, /frame-ancestors 'self'/);
  assert.match(nextConfig, /source:\s*"\/tools\/margin-analysis\/:path\*"/);
  assert.match(nextConfig, /value:\s*"SAMEORIGIN"/);
});

test("subtitle workbench no longer needs an external iframe exception", async () => {
  const nextConfig = await readProjectFile("next.config.ts");

  assert.doesNotMatch(nextConfig, /subtitleWorkbenchContentSecurityPolicy/);
  assert.doesNotMatch(nextConfig, /frame-src 'self' https:\/\/yptt-subtitle-workbench\.hf\.space/);
  assert.doesNotMatch(nextConfig, /source:\s*"\/:path\(\(\?!tools\/subtitle-workbench/);
  assert.doesNotMatch(nextConfig, /source:\s*"\/tools\/subtitle-workbench\/:path\*"/);
});

test("legacy finance AI access endpoint is removed", async () => {
  await assert.rejects(
    () => readProjectFile("src/app/api/tools/finance-ai-assistant/access/route.ts"),
    /ENOENT/,
  );
});
