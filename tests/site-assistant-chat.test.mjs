import test from "node:test";
import assert from "node:assert/strict";

for (const key of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "AI_PROVIDER_ORDER", "AI_PRIMARY_MODEL"]) {
  delete process.env[key];
}

const { POST } = await import("../src/app/api/chat/route.ts");
const { buildSiteAssistantSystemPrompt } = await import("../src/lib/ai/site-assistant-prompt.ts");
const { createSseDecoder } = await import("../src/lib/ai/sse.ts");
const { siteConfig } = await import("../src/lib/config/site.ts");
const { financeModels } = await import("../src/lib/finance/modelRegistry.ts");
const { thinkingLabContent } = await import("../src/lib/data/thinkingLabContent.ts");

const PRIMARY_URL = "https://primary.example/v1/chat/completions";
const FALLBACK_URL = "https://fallback.example/chat/completions";
let clientCounter = 0;

function configureProviders({ primary = true, fallback = true } = {}) {
  process.env.AI_PRIMARY_API_URL = PRIMARY_URL;
  if (primary) process.env.AI_PRIMARY_API_KEY = "primary-test-key";
  else delete process.env.AI_PRIMARY_API_KEY;
  process.env.DEEPSEEK_API_URL = FALLBACK_URL;
  if (fallback) process.env.DEEPSEEK_API_KEY = "fallback-test-key";
  else delete process.env.DEEPSEEK_API_KEY;
}

function chatRequest(body) {
  clientCounter += 1;
  return new Request("http://localhost/api/chat/", {
    method: "POST",
    // A distinct client per request keeps the in-memory rate limiter out of the way.
    headers: { "Content-Type": "application/json", "x-forwarded-for": `198.51.100.${clientCounter}` },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function providerStream(frames) {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function completeAnswer(...pieces) {
  return [
    ...pieces.map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`),
    `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`,
    "data: [DONE]\n\n",
  ];
}

async function readSiteEvents(response) {
  const events = [];
  const decoder = createSseDecoder((event) => events.push(event));
  decoder.push(new Uint8Array(await response.arrayBuffer()));
  decoder.finish();
  return events;
}

function mockProviders(t, responder) {
  const calls = [];
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const call = { url: String(url), init, body: JSON.parse(init.body) };
    calls.push(call);
    return responder(call, calls.length);
  });
  return calls;
}

test("the assistant prompt links site sections and takes contact details from the site config", () => {
  const prompt = buildSiteAssistantSystemPrompt();

  assert.match(prompt, /\[财务模型\]\(\/finance\)/);
  assert.match(prompt, /\[工具与思考\]\(\/thinking-lab\)/);
  assert.match(prompt, /不要只裸写 \/finance 或 \/thinking-lab/);
  assert.doesNotMatch(prompt, /财务模型：\/finance/);
  assert.ok(prompt.includes(`GitHub: ${siteConfig.links.github}`));
  assert.ok(prompt.includes(`邮箱: ${siteConfig.links.email}`));
  assert.match(prompt, /当前没有打开具体财务模型页面。/);
  assert.match(prompt, /当前没有打开具体工具与思考文章。/);
  assert.match(prompt, /只基于用户主动发来的截图、指标或数据摘要；不要假装看到了当前数据/);
  for (const model of financeModels) {
    assert.ok(prompt.includes(`[${model.title}](${model.href})`), `${model.slug} should be in the catalog`);
  }
  for (const article of thinkingLabContent) {
    assert.ok(prompt.includes(`[${article.title}](${article.href})`), `${article.slug} should be listed`);
  }
});

test("the assistant prompt carries the open model's guide and the open article's summary", () => {
  const model = financeModels.find((candidate) => candidate.aiGuide.fields.length && candidate.aiGuide.pitfalls.length);
  const article = thinkingLabContent.find((candidate) => candidate.href.startsWith("/thinking-lab/"));
  const prompt = buildSiteAssistantSystemPrompt({ activeFinanceModel: model, activeThinkingArticle: article });

  assert.ok(prompt.includes(`当前打开的财务模型：${model.title}（${model.href}）`));
  assert.ok(prompt.includes(`    - ${model.aiGuide.fields[0].name}：${model.aiGuide.fields[0].description}`));
  assert.ok(prompt.includes(`    - ${model.aiGuide.pitfalls[0]}`));
  assert.match(prompt, /如果用户说“这个模型”/);
  assert.ok(prompt.includes(`当前打开的文章：${article.title}（${article.href}）`));
  assert.match(prompt, /优先回答当前打开的文章/);
});

test("chat streams the provider answer as site SSE with one terminal event", async (t) => {
  configureProviders();
  const calls = mockProviders(t, () => providerStream(completeAnswer("你好", "，Lucas")));

  const response = await POST(chatRequest({ messages: [{ role: "user", content: "介绍一下网站" }] }));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "text/event-stream");
  assert.equal(response.headers.get("Cache-Control"), "no-store, no-cache");
  assert.match(response.headers.get("X-Request-Id"), /^[0-9a-f-]{36}$/);
  assert.deepEqual(await readSiteEvents(response), [{ text: "你好" }, { text: "，Lucas" }, { done: true }]);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, PRIMARY_URL);
  assert.equal(calls[0].init.headers.Authorization, "Bearer primary-test-key");
  assert.match(calls[0].init.headers.Accept, /text\/event-stream/);
  assert.equal(calls[0].body.stream, true);
  assert.equal(calls[0].body.max_tokens, 4096);
  assert.equal(calls[0].body.model, "gpt-5.5");
  assert.equal(calls[0].body.messages[0].role, "system");
  assert.deepEqual(calls[0].body.messages.slice(1), [{ role: "user", content: "介绍一下网站" }]);
});

test("chat resolves the open page on the server from identifiers only", async (t) => {
  configureProviders();
  const calls = mockProviders(t, () => providerStream(completeAnswer("好的")));
  const model = financeModels[0];
  const article = thinkingLabContent.find((candidate) => candidate.href.startsWith("/thinking-lab/"));

  const response = await POST(chatRequest({
    messages: [{ role: "user", content: "这个怎么用" }],
    currentFinanceModelSlug: model.slug,
    currentThinkingArticleHref: `${article.href}/`,
  }));
  await response.arrayBuffer();

  const systemPrompt = calls[0].body.messages[0].content;
  assert.ok(systemPrompt.includes(`当前打开的财务模型：${model.title}`));
  assert.ok(systemPrompt.includes(`当前打开的文章：${article.title}`));
});

test("chat fails over to the next configured provider", async (t) => {
  configureProviders();
  const calls = mockProviders(t, (call) => (
    call.url === PRIMARY_URL
      ? new Response("upstream error", { status: 500 })
      : providerStream(completeAnswer("来自备用模型"))
  ));

  const response = await POST(chatRequest({ messages: [{ role: "user", content: "你好" }] }));

  assert.deepEqual(calls.map((call) => call.url), [PRIMARY_URL, FALLBACK_URL]);
  assert.equal(calls[1].init.headers.Authorization, "Bearer fallback-test-key");
  assert.deepEqual(await readSiteEvents(response), [{ text: "来自备用模型" }, { done: true }]);
});

test("chat passes the provider Retry-After through and defaults to a minute", async (t) => {
  configureProviders({ fallback: false });
  mockProviders(t, () => new Response("busy", { status: 429, headers: { "Retry-After": "17" } }));
  const limited = await POST(chatRequest({ messages: [{ role: "user", content: "你好" }] }));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "17");
  const payload = await limited.json();
  assert.equal(payload.errorCode, "provider_rate_limited");
  assert.equal(payload.retryAfter, 17);
  assert.match(payload.requestId, /^[0-9a-f-]{36}$/);

  t.mock.restoreAll();
  mockProviders(t, () => new Response("busy", { status: 429 }));
  const fallbackDelay = await POST(chatRequest({ messages: [{ role: "user", content: "你好" }] }));
  assert.equal(fallbackDelay.status, 429);
  assert.equal((await fallbackDelay.json()).retryAfter, 60);
});

test("chat reports timeouts and missing providers with stable public errors", async (t) => {
  configureProviders({ fallback: false });
  mockProviders(t, () => {
    throw new DOMException("The operation was aborted.", "AbortError");
  });
  const timedOut = await POST(chatRequest({ messages: [{ role: "user", content: "你好" }] }));
  assert.equal(timedOut.status, 504);
  assert.equal((await timedOut.json()).errorCode, "provider_timeout");

  t.mock.restoreAll();
  configureProviders({ primary: false, fallback: false });
  const calls = mockProviders(t, () => providerStream(completeAnswer("不应调用")));
  const unconfigured = await POST(chatRequest({ messages: [{ role: "user", content: "你好" }] }));
  assert.equal(calls.length, 0);
  assert.equal(unconfigured.status, 502);
  const payload = await unconfigured.json();
  assert.equal(payload.errorCode, "provider_unavailable");
  assert.doesNotMatch(JSON.stringify(payload), /test-key|example/);
});

test("chat turns a provider stream that breaks off into an error event", async (t) => {
  configureProviders({ fallback: false });
  mockProviders(t, () => providerStream([
    `data: ${JSON.stringify({ choices: [{ delta: { content: "半句" } }] })}\n\n`,
  ]));

  const response = await POST(chatRequest({ messages: [{ role: "user", content: "你好" }] }));
  const events = await readSiteEvents(response);

  assert.deepEqual(events.slice(0, 1), [{ text: "半句" }]);
  assert.equal(events[1].errorCode, "provider_stream_failed");
  assert.match(events[1].requestId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(events.at(-1), { done: true });
  assert.equal(events.filter((event) => event.done).length, 1);
});

test("chat rejects malformed requests before calling any provider", async (t) => {
  configureProviders();
  const calls = mockProviders(t, () => providerStream(completeAnswer("不应调用")));

  const invalidJson = await POST(chatRequest("{not json"));
  assert.equal(invalidJson.status, 400);
  assert.equal((await invalidJson.json()).errorCode, "invalid_json");

  const badRole = await POST(chatRequest({ messages: [{ role: "system", content: "越权" }] }));
  assert.equal(badRole.status, 400);
  assert.equal(calls.length, 0);
});
