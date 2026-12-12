import { getChatProviders } from "../../../lib/ai/providers.ts";
import { parsePublicChatRequest, type PublicAiError } from "../../../lib/ai/public-api.ts";
import { buildSiteAssistantSystemPrompt } from "../../../lib/ai/site-assistant-prompt.ts";
import {
  createSiteSseStream,
  openFirstProviderStream,
  type ProviderStreamFailure,
} from "../../../lib/ai/streamProvider.ts";
import { findThinkingLabArticle } from "../../../lib/data/thinkingLabContent.ts";
import { getFinanceModelBySlug } from "../../../lib/finance/modelRegistry.ts";
import { enforceRateLimit } from "../../../lib/security/rate-limit.ts";

const CHAT_PRIMARY_TIMEOUT_MS = 18000;
const CHAT_RATE_LIMIT = { keyPrefix: "api-chat", limit: 30, windowMs: 60_000 };
const CHAT_MAX_TOKENS = 4096;
const STREAM_IDLE_TIMEOUT_MS = 30_000;
const STREAM_TOTAL_TIMEOUT_MS = 120_000;

const PROVIDER_FAILURE_MESSAGES: Record<ProviderStreamFailure["errorCode"], string> = {
  request_cancelled: "请求已取消。",
  provider_rate_limited: "AI 服务繁忙，请稍后重试。",
  provider_timeout: "AI 服务响应超时，请稍后重试。",
  provider_unavailable: "AI 服务暂时不可用，请稍后重试。",
};

function publicErrorResponse(
  requestId: string,
  status: number,
  errorCode: string,
  message: string,
  retryAfter?: number,
) {
  const payload: PublicAiError = {
    errorCode,
    message,
    requestId,
    ...(retryAfter ? { retryAfter } : {}),
  };
  return Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
      ...(retryAfter ? { "Retry-After": String(retryAfter) } : {}),
    },
  });
}

export async function POST(req: Request) {
  const requestId = crypto.randomUUID();
  const rateLimitError = await enforceRateLimit(req, CHAT_RATE_LIMIT);

  if (rateLimitError) return rateLimitError;

  const parsedRequest = parsePublicChatRequest(await req.text());
  if (!parsedRequest.ok) {
    return publicErrorResponse(
      requestId,
      parsedRequest.status,
      parsedRequest.errorCode,
      parsedRequest.message,
    );
  }

  // The page context is resolved from registry data on the server; the client only sends identifiers.
  const { messages, currentFinanceModelSlug, currentThinkingArticleHref } = parsedRequest.value;
  const systemPrompt = buildSiteAssistantSystemPrompt({
    activeFinanceModel: currentFinanceModelSlug ? getFinanceModelBySlug(currentFinanceModelSlug) : undefined,
    activeThinkingArticle: findThinkingLabArticle(currentThinkingArticleHref),
  });

  const upstream = await openFirstProviderStream(
    getChatProviders(CHAT_PRIMARY_TIMEOUT_MS),
    [{ role: "system", content: systemPrompt }, ...messages],
    { maxTokens: CHAT_MAX_TOKENS, requestId, signal: req.signal, logPrefix: "chat" },
  );

  if (!upstream.ok) {
    return publicErrorResponse(
      requestId,
      upstream.status,
      upstream.errorCode,
      PROVIDER_FAILURE_MESSAGES[upstream.errorCode],
      upstream.retryAfter,
    );
  }

  const body = createSiteSseStream(upstream, {
    requestId,
    idleTimeoutMs: STREAM_IDLE_TIMEOUT_MS,
    totalTimeoutMs: STREAM_TOTAL_TIMEOUT_MS,
    logPrefix: "chat",
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Request-Id": requestId,
    },
  });
}
