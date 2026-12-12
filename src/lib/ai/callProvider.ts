import type { ChatProvider } from "./providers.ts";

export type ProviderChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type ProviderAttempt = {
  model: string;
  status: number;
  errorCode?: string;
  error: string;
  finishReason?: string;
};

export type ProviderCallOptions = {
  jsonMode: boolean;
  responseFormat?: boolean;
  timeoutMs?: number;
  totalTimeoutMs?: number;
  signal?: AbortSignal;
  requestId?: string;
  maxTokens?: number;
  timeoutMessage?: string;
  emptyResponseMessage?: string;
  notConfiguredMessage?: string;
  failureMessage?: string;
  contentValidator?: (content: string) => void;
};

type ProviderSuccess = {
  ok: true;
  content: string;
  provider: string;
};

type ProviderFailure = {
  ok: false;
  status: number;
  errorCode: string;
  error: string;
  attempts: ProviderAttempt[];
};

export type ProviderResult = ProviderSuccess | ProviderFailure;

export class ProviderEmptyResponseError extends Error {
  finishReason?: string;

  constructor(finishReason?: string) {
    super("AI response was empty.");
    this.name = "ProviderEmptyResponseError";
    this.finishReason = finishReason;
  }
}

class ProviderHttpError extends Error {
  status: number;

  constructor(status: number) {
    super("AI provider request failed.");
    this.name = "ProviderHttpError";
    this.status = status;
  }
}

export function hasConfiguredProvider(providers: ChatProvider[]) {
  return providers.some((provider) => Boolean(provider.apiKey && provider.apiUrl));
}

export function extractJsonObject(text: string) {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i)?.[1]?.trim();
  const candidate = fenced ?? trimmed;

  if (!candidate.includes("{")) {
    throw new Error("AI response did not contain JSON");
  }

  if (!candidate.startsWith("{") || !candidate.endsWith("}")) {
    throw new Error("AI response must contain a single JSON object");
  }

  try {
    const parsed = JSON.parse(candidate);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("AI response must contain a single JSON object");
    }
    return parsed;
  } catch (error) {
    if (error instanceof Error && error.message === "AI response must contain a single JSON object") {
      throw error;
    }
    throw new Error("AI response must contain a single JSON object");
  }
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function getFirstChoice(payload: unknown) {
  const choices = asRecord(payload).choices;
  return Array.isArray(choices) ? asRecord(choices[0]) : {};
}

function getUpstreamStatus(error: unknown) {
  if (isAbortError(error)) {
    return 504;
  }

  if (error instanceof ProviderHttpError && error.status === 429) {
    return 429;
  }

  return 502;
}

function getUpstreamErrorCode(error: unknown) {
  if (isAbortError(error)) {
    return "provider_timeout";
  }

  if (error instanceof ProviderEmptyResponseError) {
    return "provider_empty_response";
  }

  if (error instanceof ProviderHttpError && error.status === 429) {
    return "provider_rate_limited";
  }

  return "provider_failed";
}

function getUpstreamErrorMessage(error: unknown, options: ProviderCallOptions) {
  if (isAbortError(error)) {
    return options.timeoutMessage ?? "AI generation timed out";
  }

  if (error instanceof ProviderEmptyResponseError) {
    return options.emptyResponseMessage ?? "AI response was empty";
  }

  return "AI provider request failed.";
}

/**
 * The one place that shapes an OpenAI-compatible chat completions request.
 * Both the JSON calls below and the streaming chat (streamProvider.ts) use it.
 */
export function providerRequestInit(
  provider: ChatProvider,
  body: Record<string, unknown>,
  { accept, signal }: { accept: string; signal: AbortSignal },
): RequestInit {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${provider.apiKey}`,
      "User-Agent": "Mozilla/5.0 (compatible; YinPengtaoWebsite/1.0)",
      Accept: accept,
    },
    body: JSON.stringify({ model: provider.model, ...body }),
    signal,
  };
}

export async function callProvider(
  provider: ChatProvider,
  messages: ProviderChatMessage[],
  options: ProviderCallOptions,
) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs ?? provider.timeoutMs);
  const shouldUseProviderJsonMode = options.jsonMode && options.responseFormat !== false;

  try {
    const response = await fetch(provider.apiUrl, providerRequestInit(provider, {
      max_tokens: options.maxTokens ?? (options.jsonMode ? 1800 : 1200),
      stream: false,
      ...(shouldUseProviderJsonMode ? { response_format: { type: "json_object" } } : {}),
      messages,
    }, {
      accept: "application/json",
      signal: options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal,
    }));

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      console.error(JSON.stringify({
        event: "ai_provider_http_error",
        provider: provider.model,
        status: response.status,
        requestId: options.requestId,
      }));
      throw new ProviderHttpError(response.status);
    }

    const payload = await response.json();
    const choice = getFirstChoice(payload);
    const content = asRecord(choice.message).content;

    if (typeof content !== "string" || !content.trim()) {
      const finishReason = typeof choice.finish_reason === "string" &&
        ["stop", "length", "content_filter", "tool_calls", "function_call"].includes(choice.finish_reason)
        ? choice.finish_reason : undefined;
      throw new ProviderEmptyResponseError(finishReason);
    }

    return content;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function callFirstConfiguredProvider(
  providers: ChatProvider[],
  messages: ProviderChatMessage[],
  options: ProviderCallOptions,
): Promise<ProviderResult> {
  const attempts: ProviderAttempt[] = [];
  const deadline = options.totalTimeoutMs === undefined ? undefined : AbortSignal.timeout(options.totalTimeoutMs);
  const signal = deadline && options.signal ? AbortSignal.any([deadline, options.signal]) : deadline ?? options.signal;
  function stopped(): ProviderFailure | undefined {
    if (options.signal?.aborted) {
      return { ok: false, status: 499, errorCode: "request_cancelled", error: "Request cancelled.", attempts };
    }
    if (deadline?.aborted) {
      return { ok: false, status: 504, errorCode: "provider_timeout", error: options.timeoutMessage ?? "AI generation timed out", attempts };
    }
  }
  let calledConfiguredProvider = false;

  for (const provider of providers) {
    const stoppedBeforeCall = stopped();
    if (stoppedBeforeCall) return stoppedBeforeCall;
    if (!provider.apiKey || !provider.apiUrl) {
      attempts.push({
        model: provider.model,
        status: 503,
        errorCode: "provider_not_configured",
        error: "Provider missing apiKey or apiUrl",
      });
      continue;
    }

    calledConfiguredProvider = true;

    try {
      const content = await callProvider(provider, messages, { ...options, signal });
      const stoppedAfterCall = stopped();
      if (stoppedAfterCall) return stoppedAfterCall;
      options.contentValidator?.(content);
      return { ok: true, content, provider: provider.model };
    } catch (error) {
      const stoppedAfterError = stopped();
      if (stoppedAfterError) return stoppedAfterError;
      attempts.push({
        model: provider.model,
        status: getUpstreamStatus(error),
        errorCode: getUpstreamErrorCode(error),
        error: getUpstreamErrorMessage(error, options),
        ...(error instanceof ProviderEmptyResponseError && error.finishReason
          ? { finishReason: error.finishReason }
          : {}),
      });
    }
  }

  if (!calledConfiguredProvider) {
    return {
      ok: false,
      status: 503,
      errorCode: "provider_not_configured",
      error: options.notConfiguredMessage ?? "No AI provider is configured.",
      attempts,
    };
  }

  const timeoutAttempt = attempts.find((attempt) => attempt.errorCode === "provider_timeout");
  const emptyAttempt = attempts.find((attempt) => attempt.errorCode === "provider_empty_response");

  return {
    ok: false,
    status: timeoutAttempt ? 504 : attempts.some((attempt) => attempt.errorCode === "provider_rate_limited") ? 429 : 502,
    errorCode: timeoutAttempt
      ? "provider_timeout"
      : attempts.some((attempt) => attempt.errorCode === "provider_rate_limited")
        ? "provider_rate_limited"
        : emptyAttempt
          ? "provider_empty_response"
          : "provider_failed",
    error: attempts.at(-1)?.error || options.failureMessage || "AI provider failed.",
    attempts,
  };
}
