import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createPrivateToolAccessToken } from "../src/lib/security/private-tool-access.ts";
import {
  readPrivateToolAccessTokenFromHeaders,
  verifyPrivateToolAccessTokenForMiddleware,
} from "../src/lib/security/private-tool-access-edge.ts";
import { POST } from "../src/app/api/private-tool-access/route.ts";

process.env.PRIVATE_TOOL_ACCESS_KEY = "edge-compatible-private-tool-key";
process.env.PRIVATE_TOOL_TOKEN_SECRET = "edge-compatible-private-tool-signing-secret";

test("middleware private tool verifier accepts tokens from the server signer", async () => {
  const now = 1_782_493_900_000;
  const token = createPrivateToolAccessToken("lucas:stock-decision", now);

  assert.equal(await verifyPrivateToolAccessTokenForMiddleware(token, now + 1_000), true);
});

test("middleware private tool verifier rejects expired or malformed tokens", async () => {
  const now = 1_782_493_900_000;
  const expiredToken = createPrivateToolAccessToken("lucas:stock-decision", now - 2 * 60 * 60 * 1000 - 1);

  assert.equal(await verifyPrivateToolAccessTokenForMiddleware(expiredToken, now), false);
  assert.equal(await verifyPrivateToolAccessTokenForMiddleware("not-a-token", now), false);
  assert.equal(await verifyPrivateToolAccessTokenForMiddleware(null, now), false);
});

test("the finance beta and Lucas workbench issue separate credentials", async (t) => {
  const ownerKey = "fixture-workbench-code";
  const betaKey = "edge-compatible-private-tool-key";
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: [1, 60000] }));
  const saved = process.env.LUCAS_WORKBENCH_ACCESS_KEY;
  t.after(() => {
    if (saved === undefined) delete process.env.LUCAS_WORKBENCH_ACCESS_KEY;
    else process.env.LUCAS_WORKBENCH_ACCESS_KEY = saved;
  });
  process.env.LUCAS_WORKBENCH_ACCESS_KEY = ownerKey;

  async function exchange(scope, key) {
    return POST(new Request("http://localhost/api/private-tool-access/", {
      method: "POST", body: JSON.stringify({ scope, key }),
    }));
  }
  for (const [scope, key, otherScope] of [
    ["finance:profit-structure", betaKey, "lucas:stock-decision"],
    ["lucas:stock-decision", ownerKey, "finance:profit-structure"],
  ]) {
    const response = await exchange(scope, key);
    assert.equal(response.status, 200);
    const { token } = await response.json();
    assert.equal(await verifyPrivateToolAccessTokenForMiddleware(token, Date.now(), { scope }), true);
    assert.equal(await verifyPrivateToolAccessTokenForMiddleware(token, Date.now(), { scope: otherScope }), false);
    assert.equal((await exchange(otherScope, key)).status, 401);
  }
  process.env.LUCAS_WORKBENCH_ACCESS_KEY = betaKey;
  assert.equal((await exchange("lucas:stock-decision", betaKey)).status, 503);
});

test("middleware accepts only the private tool access header", () => {
  const headers = new Headers({
    "X-Private-Tool-Access": "new-token",
    "X-Finance-AI-Access": "legacy-token",
  });

  assert.equal(readPrivateToolAccessTokenFromHeaders(headers), "new-token");
  assert.equal(readPrivateToolAccessTokenFromHeaders(new Headers({
    "X-Finance-AI-Access": "legacy-token",
  })), null);
});

test("middleware protects the private stock decision API", async () => {
  const middleware = await readFile(new URL("../middleware.ts", import.meta.url), "utf8");
  const route = await readFile(new URL("../src/app/api/lucas/stock-decision/route.ts", import.meta.url), "utf8");

  assert.match(middleware, /matcher:\s*\[\s*"\/api\/lucas\/stock-decision\/:path\*"\s*\]/);
  assert.match(middleware, /readPrivateToolAccessTokenFromHeaders/);
  assert.match(middleware, /verifyPrivateToolAccessTokenForMiddleware/);
  assert.match(middleware, /access_denied/);
  assert.doesNotMatch(route, /readPrivateToolAccessToken/);
  assert.doesNotMatch(route, /verifyPrivateToolAccessToken/);
});
