import test from "node:test";
import assert from "node:assert/strict";
import { access } from "node:fs/promises";

process.env.PRIVATE_TOOL_ACCESS_KEY = "fixture-private-tool-key";
process.env.PRIVATE_TOOL_TOKEN_SECRET = "fixture-private-tool-signing-secret";

const {
  createPrivateToolAccessToken,
  hasPrivateToolAccess,
  readPrivateToolAccessToken,
  verifyPrivateToolAccessToken,
} = await import("../src/lib/security/private-tool-access.ts");
const { PRIVATE_TOOL_ACCESS_HEADER } = await import("../src/lib/private-tool-access/constants.ts");
const { POST: exchangeAccessCode } = await import("../src/app/api/private-tool-access/route.ts");
const { GET: getStockDecision } = await import("../src/app/api/lucas/stock-decision/route.ts");

const AUDIENCE = { audience: "lucas-private-tools" };

function stockDecisionRequest(token) {
  return new Request("http://localhost/api/lucas/stock-decision/", {
    headers: token ? { [PRIVATE_TOOL_ACCESS_HEADER]: token } : {},
  });
}

test("private tool verifier accepts tokens from the server signer", () => {
  const now = 1_782_493_900_000;
  const token = createPrivateToolAccessToken("lucas:stock-decision", now);

  assert.equal(verifyPrivateToolAccessToken(token, now + 1_000, { ...AUDIENCE, scope: "lucas:stock-decision" }), true);
});

test("private tool verifier rejects expired, malformed or foreign tokens", () => {
  const now = 1_782_493_900_000;
  const expiredToken = createPrivateToolAccessToken("lucas:stock-decision", now - 2 * 60 * 60 * 1000 - 1);
  const [payload, signature] = createPrivateToolAccessToken("lucas:stock-decision", now).split(".");

  assert.equal(verifyPrivateToolAccessToken(expiredToken, now), false);
  assert.equal(verifyPrivateToolAccessToken("not-a-token", now), false);
  assert.equal(verifyPrivateToolAccessToken(null, now), false);
  assert.equal(verifyPrivateToolAccessToken(`${payload}.${signature}x`, now), false, "tampered signature");
  assert.equal(verifyPrivateToolAccessToken(`${payload}.${signature}.extra`, now), false, "extra segment");
  assert.equal(
    verifyPrivateToolAccessToken(createPrivateToolAccessToken("lucas:stock-decision", now), now, { audience: "someone-else" }),
    false,
  );
});

test("the finance beta and Lucas workbench issue separate credentials", async (t) => {
  const ownerKey = "fixture-workbench-code";
  const betaKey = process.env.PRIVATE_TOOL_ACCESS_KEY;
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: [1, 60000] }));
  const saved = process.env.LUCAS_WORKBENCH_ACCESS_KEY;
  t.after(() => {
    if (saved === undefined) delete process.env.LUCAS_WORKBENCH_ACCESS_KEY;
    else process.env.LUCAS_WORKBENCH_ACCESS_KEY = saved;
  });
  process.env.LUCAS_WORKBENCH_ACCESS_KEY = ownerKey;

  async function exchange(scope, key) {
    return exchangeAccessCode(new Request("http://localhost/api/private-tool-access/", {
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
    assert.equal(verifyPrivateToolAccessToken(token, Date.now(), { ...AUDIENCE, scope }), true);
    assert.equal(verifyPrivateToolAccessToken(token, Date.now(), { ...AUDIENCE, scope: otherScope }), false);
    assert.equal((await exchange(otherScope, key)).status, 401);
  }
  process.env.LUCAS_WORKBENCH_ACCESS_KEY = betaKey;
  assert.equal((await exchange("lucas:stock-decision", betaKey)).status, 503);
});

test("private routes read only the private tool access header", () => {
  const headers = new Headers({
    "X-Private-Tool-Access": "new-token",
    "X-Finance-AI-Access": "legacy-token",
  });

  assert.equal(readPrivateToolAccessToken(headers), "new-token");
  assert.equal(readPrivateToolAccessToken(new Headers({ "X-Finance-AI-Access": "legacy-token" })), null);
});

test("the stock decision handler authorizes each request itself", async () => {
  const now = Date.now();
  const ownerToken = createPrivateToolAccessToken("lucas:stock-decision", now);
  const betaToken = createPrivateToolAccessToken("finance:profit-structure", now);

  assert.equal(hasPrivateToolAccess(stockDecisionRequest(ownerToken).headers, "lucas:stock-decision", now), true);
  assert.equal(hasPrivateToolAccess(stockDecisionRequest(betaToken).headers, "lucas:stock-decision", now), false);

  for (const token of [undefined, "not-a-token", betaToken]) {
    const denied = await getStockDecision(stockDecisionRequest(token));
    assert.equal(denied.status, 401, `token ${token ?? "(none)"} should be rejected`);
    assert.equal(denied.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await denied.json(), { error: "access_denied" });
  }

  const allowed = await getStockDecision(stockDecisionRequest(ownerToken));
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("Cache-Control"), "no-store");
  assert.match(allowed.headers.get("Content-Type"), /text\/html/);
  assert.match(await allowed.text(), /kelly-app/);
});

test("the deprecated middleware convention stays retired", async () => {
  // Next 16 renamed middleware.ts to proxy.ts. A future proxy.ts may pre-filter requests,
  // but private handlers must keep authorizing themselves (see the test above).
  for (const file of ["../middleware.ts", "../src/middleware.ts"]) {
    await assert.rejects(access(new URL(file, import.meta.url)), /ENOENT/, `${file} should not exist`);
  }
});
