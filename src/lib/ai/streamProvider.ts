import { providerRequestInit, type ProviderChatMessage } from "./callProvider.ts";
import type { ChatProvider } from "./providers.ts";
import { parseRetryAfterSeconds } from "./public-api.ts";
import { createProviderSseDecoder, encodeSiteSseEvent } from "./sse.ts";

/**
 * Streaming counterpart of `callFirstConfiguredProvider`: opens a streamed chat
 * completion with the first provider that answers, then re-encodes the provider
 * stream as the site's own SSE protocol (see sse.ts).
 */

export type ProviderStreamFailure = {
  ok: false;
  status: 499 | 429 | 504 | 502;
  errorCode: "request_cancelled" | "provider_rate_limited" | "provider_timeout" | "provider_unavailable";
  retryAfter?: number;
};

export type OpenedProviderStream = {
  ok: true;
  provider: string;
  body: ReadableStream<Uint8Array>;
  /** Aborting it closes the upstream connection. */
  controller: AbortController;
};

export type OpenProviderStreamOptions = {
  maxTokens: number;
  requestId: string;
  /** The visitor's request signal: a disconnect stops trying further providers. */
  signal?: AbortSignal;
  /** Prefix for structured log events, e.g. `chat` logs `chat_upstream_http_error`. */
  logPrefix: string;
};

export async function openFirstProviderStream(
  providers: ChatProvider[],
  messages: ProviderChatMessage[],
  { maxTokens, requestId, signal, logPrefix }: OpenProviderStreamOptions,
): Promise<OpenedProviderStream | ProviderStreamFailure> {
  let lastStatus = 503;
  let lastRetryAfter: number | undefined;

  for (const provider of providers) {
    if (signal?.aborted) return { ok: false, status: 499, errorCode: "request_cancelled" };
    if (!provider.apiKey || !provider.apiUrl) continue;

    const controller = new AbortController();
    const fetchSignal = signal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([signal, controller.signal])
      : controller.signal;
    // Only the wait for response headers is bounded here; the body has its own idle and total limits.
    const headerTimeoutId = setTimeout(() => controller.abort(), provider.timeoutMs);

    try {
      const response = await fetch(provider.apiUrl, providerRequestInit(provider, {
        max_tokens: maxTokens,
        stream: true,
        messages,
      }, {
        accept: "application/json, text/event-stream",
        signal: fetchSignal,
      }));

      if (response.ok && response.body) {
        return { ok: true, provider: provider.model, body: response.body, controller };
      }

      lastStatus = response.status;
      if (response.status === 429) {
        lastRetryAfter = parseRetryAfterSeconds(response.headers.get("Retry-After"));
      }
      await response.body?.cancel().catch(() => undefined);
      console.error(JSON.stringify({
        event: `${logPrefix}_upstream_http_error`,
        requestId,
        provider: provider.model,
        status: response.status,
      }));
      controller.abort();
    } catch (error) {
      lastStatus = error instanceof DOMException && error.name === "AbortError" ? 504 : 502;
      console.error(JSON.stringify({
        event: `${logPrefix}_upstream_request_error`,
        requestId,
        provider: provider.model,
        status: lastStatus,
      }));
      controller.abort();
    } finally {
      clearTimeout(headerTimeoutId);
    }
  }

  if (lastStatus === 429 || lastRetryAfter) {
    return { ok: false, status: 429, errorCode: "provider_rate_limited", retryAfter: lastRetryAfter ?? 60 };
  }
  if (lastStatus === 504) {
    return { ok: false, status: 504, errorCode: "provider_timeout" };
  }
  // Also covers "no provider configured", which the chat widget answers with its local fallback.
  return { ok: false, status: 502, errorCode: "provider_unavailable" };
}

async function readWithIdleTimeout(reader: ReadableStreamDefaultReader<Uint8Array>, idleTimeoutMs: number) {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new DOMException("AI stream idle timeout", "AbortError")),
          idleTimeoutMs,
        );
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export type SiteSseStreamOptions = {
  requestId: string;
  idleTimeoutMs: number;
  totalTimeoutMs: number;
  logPrefix: string;
  /** Visitor-facing text sent when the provider stream breaks off. */
  interruptedMessage?: string;
};

/**
 * Re-encodes a provider stream as site SSE: `{ text }` frames, then exactly one
 * `[DONE]`. A broken or incomplete provider stream ends with an error frame
 * instead of silently truncating the answer.
 */
export function createSiteSseStream(
  upstream: Pick<OpenedProviderStream, "body" | "controller">,
  {
    requestId,
    idleTimeoutMs,
    totalTimeoutMs,
    logPrefix,
    interruptedMessage = "AI 服务连接中断，请重试。",
  }: SiteSseStreamOptions,
) {
  const encoder = new TextEncoder();
  const reader = upstream.body.getReader();
  const upstreamController = upstream.controller;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let emittedDone = false;
      const emitDone = () => {
        if (emittedDone) return;
        emittedDone = true;
        controller.enqueue(encoder.encode(encodeSiteSseEvent({ done: true })));
      };
      const parser = createProviderSseDecoder((text) => {
        controller.enqueue(encoder.encode(encodeSiteSseEvent({ text })));
      });
      const totalTimeoutId = setTimeout(() => upstreamController.abort(), totalTimeoutMs);

      try {
        while (!parser.ended) {
          const { done, value } = await readWithIdleTimeout(reader, idleTimeoutMs);
          if (done) break;
          parser.push(value);
        }
        if (!parser.finish()) throw new Error("Incomplete provider stream");
        emitDone();
        controller.close();
      } catch {
        console.error(JSON.stringify({
          event: `${logPrefix}_upstream_stream_error`,
          requestId,
        }));
        controller.enqueue(encoder.encode(encodeSiteSseEvent({
          error: interruptedMessage,
          errorCode: "provider_stream_failed",
          requestId,
        })));
        emitDone();
        controller.close();
      } finally {
        clearTimeout(totalTimeoutId);
        upstreamController.abort();
        await reader.cancel().catch(() => undefined);
      }
    },
    async cancel() {
      upstreamController.abort();
      await reader.cancel().catch(() => undefined);
    },
  });
}
