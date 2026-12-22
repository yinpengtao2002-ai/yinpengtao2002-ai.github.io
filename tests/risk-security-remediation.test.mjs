import test from "node:test";
import assert from "node:assert/strict";

test("the global CSP removes uploaded-content script escalation paths", async () => {
  const { default: nextConfig } = await import("../next.config.ts");
  const globalRule = (await nextConfig.headers()).find((rule) => rule.source === "/:path*");
  const policy = globalRule.headers.find((header) => header.key === "Content-Security-Policy").value;

  assert.match(policy, /script-src-attr 'none'/);
  assert.equal(policy.split("; ").find((directive) => directive.startsWith("connect-src ")), "connect-src 'self'");
});
