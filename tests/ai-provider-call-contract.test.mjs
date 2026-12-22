import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readProjectFile(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

async function importProviderHelper() {
  return import("../src/lib/ai/callProvider.ts");
}

function makeProvider(overrides = {}) {
  return {
    model: "test-model",
    apiUrl: "https://example.test/v1/chat/completions",
    apiKey: "test-key",
    timeoutMs: 1000,
    ...overrides,
  };
}

test("shared AI provider helper accepts one complete JSON object only", async () => {
  const { extractJsonObject } = await importProviderHelper();

  assert.deepEqual(extractJsonObject("```json\n{\"ok\":true}\n```"), { ok: true });
  assert.deepEqual(extractJsonObject("{\"answer\":\"可以\"}"), { answer: "可以" });
  assert.throws(() => extractJsonObject("前置说明 {\"answer\":\"可以\"} 后置说明"), /single JSON object/);
  assert.throws(() => extractJsonObject("{\"a\":1}\n{\"b\":2}"), /single JSON object/);
  assert.throws(() => extractJsonObject("没有 JSON"), /AI response did not contain JSON/);
});

test("shared AI provider helper skips unconfigured providers and calls the first usable model", async () => {
  const { callFirstConfiguredProvider } = await importProviderHelper();
  const originalFetch = global.fetch;
  const calls = [];

  global.fetch = async (_url, init) => {
    calls.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(JSON.stringify({
      choices: [{ message: { content: "```json\n{\"cards\":[]}\n```" } }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const result = await callFirstConfiguredProvider(
      [
        makeProvider({ model: "missing-key", apiKey: "" }),
        makeProvider({ model: "usable-model" }),
      ],
      [{ role: "user", content: "生成单词卡" }],
      { jsonMode: true, maxTokens: 1234 },
    );

    assert.equal(result.ok, true);
    assert.equal(result.provider, "usable-model");
    assert.equal(result.content, "```json\n{\"cards\":[]}\n```");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].model, "usable-model");
    assert.equal(calls[0].max_tokens, 1234);
    assert.deepEqual(calls[0].response_format, { type: "json_object" });
  } finally {
    global.fetch = originalFetch;
  }
});

test("shared AI provider helper reports empty provider content with finish reason", async () => {
  const { callFirstConfiguredProvider } = await importProviderHelper();
  const originalFetch = global.fetch;

  global.fetch = async () => new Response(JSON.stringify({
    choices: [{ finish_reason: "length", message: { content: "" } }],
  }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

  try {
    const result = await callFirstConfiguredProvider(
      [makeProvider()],
      [{ role: "user", content: "分析销量" }],
      { jsonMode: false },
    );

    assert.equal(result.ok, false);
    assert.equal(result.status, 502);
    assert.equal(result.errorCode, "provider_empty_response");
    assert.equal(result.attempts[0].errorCode, "provider_empty_response");
    assert.equal(result.attempts[0].finishReason, "length");
  } finally {
    global.fetch = originalFetch;
  }
});

test("upstream error bodies stay out of responses and logs", async (t) => {
  const { callFirstConfiguredProvider } = await importProviderHelper();
  const originalFetch = global.fetch;
  global.fetch = async () => new Response("secret account quota and gateway details", { status: 429 });
  const logger = t.mock.method(console, "error", () => {});

  try {
    const result = await callFirstConfiguredProvider(
      [makeProvider()],
      [{ role: "user", content: "test" }],
      { jsonMode: false },
    );

    assert.equal(result.ok, false);
    assert.doesNotMatch(result.error, /secret|quota|gateway/i);
    assert.doesNotMatch(result.attempts[0].error, /secret|quota|gateway/i);
    assert.doesNotMatch(JSON.stringify(logger.mock.calls.map((call) => call.arguments)), /secret|quota|gateway/i);
  } finally {
    global.fetch = originalFetch;
  }
});

for (const stop of ["client cancelled", "deadline expired"]) {
  test(`a provider call ends without starting a fallback when ${stop}`, async (t) => {
    const { callFirstConfiguredProvider } = await importProviderHelper();
    const controller = new AbortController();
    const calls = [];
    t.mock.method(globalThis, "fetch", async (_url, { signal }) => {
      calls.push(signal);
      return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
    });
    const cancelled = stop === "client cancelled";
    const resultPromise = callFirstConfiguredProvider(
      [makeProvider(), makeProvider({ model: "backup" })], [],
      { jsonMode: false, signal: controller.signal, totalTimeoutMs: cancelled ? 1000 : 20 },
    );
    if (cancelled) controller.abort();
    const result = await resultPromise;
    assert.equal(result.errorCode, cancelled ? "request_cancelled" : "provider_timeout");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].aborted, true);
  });
}

test("an early transient failure may use a configured fallback before the deadline", async (t) => {
  const { callFirstConfiguredProvider } = await importProviderHelper();
  const calls = [];
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const { model } = JSON.parse(init.body);
    calls.push(model);
    return model === "primary" ? new Response(null, { status: 503 })
      : Response.json({ choices: [{ message: { content: "完整回答" } }] });
  });
  const result = await callFirstConfiguredProvider(
    [makeProvider({ model: "primary" }), makeProvider({ model: "backup" })], [],
    { jsonMode: false, totalTimeoutMs: 1000 },
  );
  assert.equal(result.content, "完整回答");
  assert.deepEqual(calls, ["primary", "backup"]);
});

test("the deployed AI route opts into client cancellation on Vercel", async () => {
  const config = JSON.parse(await readProjectFile("vercel.json"));
  const file = "src/app/api/tools/study-cards/route.ts";
  assert.equal(config.functions[file]?.supportsCancellation, true);
  assert.match(await readProjectFile(file), /req\.signal/);
});

test("the study card route uses the shared provider helper", async () => {
  const helper = await readProjectFile("src/lib/ai/callProvider.ts");
  const studyCardsRoute = await readProjectFile("src/app/api/tools/study-cards/route.ts");
  const pronunciationRoute = await readProjectFile("src/app/api/tools/study-cards/pronunciation/route.ts");

  assert.match(helper, /export async function callFirstConfiguredProvider/);
  assert.match(helper, /export function hasConfiguredProvider/);
  assert.match(helper, /export function extractJsonObject/);

  assert.match(studyCardsRoute, /callProvider\.ts|@\/lib\/ai\/callProvider/);
  assert.doesNotMatch(studyCardsRoute, /async function callProvider\(/);
  assert.doesNotMatch(studyCardsRoute, /function extractJsonObject\(/);
  assert.doesNotMatch(studyCardsRoute, /function hasConfiguredProvider\(/);

  assert.match(pronunciationRoute, /response_format:\s*"mp3"/);
  assert.doesNotMatch(pronunciationRoute, /callProvider\.ts|@\/lib\/ai\/callProvider/);
});
