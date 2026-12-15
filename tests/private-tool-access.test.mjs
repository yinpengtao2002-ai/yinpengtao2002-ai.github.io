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

const AUDIENCE = { audience: "lucas-private-tools" };
const SCOPE = "finance:profit-structure";

function accessHeaders(token) {
  return new Headers(token ? { [PRIVATE_TOOL_ACCESS_HEADER]: token } : {});
}

test("private tool verifier accepts tokens from the server signer", () => {
  const now = 1_782_493_900_000;
  const token = createPrivateToolAccessToken(SCOPE, now);

  assert.equal(verifyPrivateToolAccessToken(token, now + 1_000, { ...AUDIENCE, scope: SCOPE }), true);
});

test("private tool verifier rejects expired, malformed or foreign tokens", () => {
  const now = 1_782_493_900_000;
  const expiredToken = createPrivateToolAccessToken(SCOPE, now - 2 * 60 * 60 * 1000 - 1);
  const [payload, signature] = createPrivateToolAccessToken(SCOPE, now).split(".");

  assert.equal(verifyPrivateToolAccessToken(expiredToken, now), false);
  assert.equal(verifyPrivateToolAccessToken("not-a-token", now), false);
  assert.equal(verifyPrivateToolAccessToken(null, now), false);
  assert.equal(verifyPrivateToolAccessToken(`${payload}.${signature}x`, now), false, "tampered signature");
  assert.equal(verifyPrivateToolAccessToken(`${payload}.${signature}.extra`, now), false, "extra segment");
  assert.equal(
    verifyPrivateToolAccessToken(createPrivateToolAccessToken(SCOPE, now), now, { audience: "someone-else" }),
    false,
  );
});

test("the access endpoint issues a scoped credential only for the matching code", async (t) => {
  const key = process.env.PRIVATE_TOOL_ACCESS_KEY;
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: [1, 60000] }));
  t.after(() => { process.env.PRIVATE_TOOL_ACCESS_KEY = key; });

  async function exchange(scope, accessKey) {
    return exchangeAccessCode(new Request("http://localhost/api/private-tool-access/", {
      method: "POST", body: JSON.stringify({ scope, key: accessKey }),
    }));
  }
  const response = await exchange(SCOPE, key);
  assert.equal(response.status, 200);
  const { token } = await response.json();
  assert.equal(verifyPrivateToolAccessToken(token, Date.now(), { ...AUDIENCE, scope: SCOPE }), true);
  assert.equal((await exchange(SCOPE, "wrong-code")).status, 401);
  assert.notEqual((await exchange("lucas:stock-decision", key)).status, 200, "retired scopes stay closed");

  process.env.PRIVATE_TOOL_ACCESS_KEY = process.env.PRIVATE_TOOL_TOKEN_SECRET;
  assert.equal((await exchange(SCOPE, process.env.PRIVATE_TOOL_TOKEN_SECRET)).status, 503);
});

test("private routes read only the private tool access header", () => {
  const headers = new Headers({
    "X-Private-Tool-Access": "new-token",
    "X-Finance-AI-Access": "legacy-token",
  });

  assert.equal(readPrivateToolAccessToken(headers), "new-token");
  assert.equal(readPrivateToolAccessToken(new Headers({ "X-Finance-AI-Access": "legacy-token" })), null);
});

test("request authorization rejects missing, malformed and wrongly scoped tokens", () => {
  const now = Date.now();
  const token = createPrivateToolAccessToken(SCOPE, now);

  assert.equal(hasPrivateToolAccess(accessHeaders(token), SCOPE, now), true);
  assert.equal(hasPrivateToolAccess(accessHeaders(token), "another:scope", now), false);
  for (const bad of [undefined, "not-a-token"]) {
    assert.equal(hasPrivateToolAccess(accessHeaders(bad), SCOPE, now), false);
  }
});

test("the deprecated middleware convention stays retired", async () => {
  // Next 16 renamed middleware.ts to proxy.ts. A future proxy.ts may pre-filter requests,
  // but private handlers must keep authorizing themselves (see the test above).
  for (const file of ["../middleware.ts", "../src/middleware.ts"]) {
    await assert.rejects(access(new URL(file, import.meta.url)), /ENOENT/, `${file} should not exist`);
  }
});
