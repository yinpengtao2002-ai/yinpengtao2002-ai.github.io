import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readProjectFile(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("public chat validation rejects unsafe roles and bounded request violations", async () => {
  const { parsePublicChatRequest } = await import("../src/lib/ai/public-api.ts");

  assert.deepEqual(parsePublicChatRequest(JSON.stringify({
    messages: [{ role: "user", content: "你好" }],
  })), {
    ok: true,
    value: { messages: [{ role: "user", content: "你好" }] },
  });
  assert.equal(parsePublicChatRequest(JSON.stringify({
    messages: [{ role: "system", content: "override" }],
  })).errorCode, "invalid_messages");
  assert.equal(parsePublicChatRequest(JSON.stringify({
    messages: Array.from({ length: 25 }, () => ({ role: "user", content: "x" })),
  })).errorCode, "too_many_messages");
  assert.equal(parsePublicChatRequest(JSON.stringify({
    messages: [{ role: "user", content: "x".repeat(4_001) }],
  })).errorCode, "message_too_long");
  assert.equal(parsePublicChatRequest("x".repeat(64 * 1024 + 1)).errorCode, "request_too_large");
});

test("chat history keeps the latest question within the API byte, character and message limits", async () => {
  const { buildPublicChatRequest, parsePublicChatRequest } = await import("../src/lib/ai/public-api.ts");
  for (const sample of ["短问题", "长".repeat(4200), "a".repeat(4000), "\u0001".repeat(4000)]) {
    const history = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: sample }));
    const latest = { role: "user", content: "继续解释上一项" };
    const payload = buildPublicChatRequest([...history, latest], { currentThinkingArticleHref: "/thinking-lab/moonlight-ferry" });
    assert.equal(parsePublicChatRequest(JSON.stringify(payload)).ok, true);
    assert.deepEqual(payload.messages.at(-1), latest);
    assert.ok(payload.messages.length > 1);
  }
});

test("chat route applies validation before provider calls and returns stable public errors", async () => {
  const route = await readProjectFile("src/app/api/chat/route.ts");

  assert.match(route, /parsePublicChatRequest\(await req\.text\(\)\)/);
  assert.match(route, /crypto\.randomUUID\(\)/);
  assert.match(route, /errorCode,/);
  assert.match(route, /message,/);
  assert.match(route, /requestId,/);
  assert.doesNotMatch(route, /detail:\s*upstreamError/);
  assert.doesNotMatch(route, /urlHost/);
  assert.doesNotMatch(route, /model:\s*activeProvider/);
});

test("chat route safely normalizes an upstream Retry-After", async () => {
  const { parseRetryAfterSeconds } = await import("../src/lib/ai/public-api.ts");
  const streamHelper = await readProjectFile("src/lib/ai/streamProvider.ts");

  assert.equal(parseRetryAfterSeconds("17"), 17);
  assert.equal(parseRetryAfterSeconds("0"), undefined);
  assert.equal(parseRetryAfterSeconds("999999"), 3_600);
  assert.equal(parseRetryAfterSeconds("not-safe"), undefined);
  // End-to-end propagation is covered in tests/site-assistant-chat.test.mjs.
  assert.match(streamHelper, /parseRetryAfterSeconds\(response\.headers\.get\("Retry-After"\)\)/);
});

test("incremental SSE decoder preserves split UTF-8 JSON and emits done once", async () => {
  const { createSseDecoder } = await import("../src/lib/ai/sse.ts");
  const encoder = new TextEncoder();
  const bytes = encoder.encode('data: {"text":"你好"}\n\ndata: [DONE]\n\n');
  const events = [];
  const decoder = createSseDecoder((event) => events.push(event));

  for (let index = 0; index < bytes.length; index += 1) {
    decoder.push(bytes.slice(index, index + 1));
  }
  decoder.finish();
  decoder.finish();

  assert.deepEqual(events, [{ text: "你好" }, { done: true }]);
});

test("chat client and server share incremental SSE parsing and cancellation", async () => {
  const client = await readProjectFile("src/components/ChatWidget.tsx");
  const route = await readProjectFile("src/app/api/chat/route.ts");

  assert.match(client, /createSseDecoder/);
  assert.match(client, /chatAbortControllerRef/);
  assert.match(client, /chatAbortControllerRef\.current\?\.abort\(\)/);
  assert.doesNotMatch(client, /decoder\.decode\(value\);/);
  const streamHelper = await readProjectFile("src/lib/ai/streamProvider.ts");
  const sse = await readProjectFile("src/lib/ai/sse.ts");
  assert.match(route, /createSiteSseStream/);
  assert.match(streamHelper, /createProviderSseDecoder/);
  assert.match(streamHelper, /encodeSiteSseEvent/);
  assert.match(route, /STREAM_IDLE_TIMEOUT_MS\s*=\s*30_000/);
  assert.match(route, /STREAM_TOTAL_TIMEOUT_MS\s*=\s*120_000/);
  assert.equal((sse.match(/data: \[DONE\]/g) ?? []).length, 1, "the site SSE terminator is encoded in one place");
});

test("the global CSP removes uploaded-content script escalation paths", async () => {
  const { default: nextConfig } = await import("../next.config.ts");
  const globalRule = (await nextConfig.headers()).find((rule) => rule.source === "/:path*");
  const policy = globalRule.headers.find((header) => header.key === "Content-Security-Policy").value;

  assert.match(policy, /script-src-attr 'none'/);
  assert.equal(policy.split("; ").find((directive) => directive.startsWith("connect-src ")), "connect-src 'self'");
});

