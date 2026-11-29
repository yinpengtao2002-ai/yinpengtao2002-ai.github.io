import { createPrivateToolAccessToken, getPrivateToolAccessTokenExpiry, isPrivateToolAccessConfigured, isPrivateToolAccessKeyValid } from "../../../lib/security/private-tool-access.ts";
import { enforceRateLimit } from "../../../lib/security/rate-limit.ts";
import { isPrivateToolScope } from "../../../lib/private-tool-access/constants.ts";

const PRIVATE_TOOL_ACCESS_RATE_LIMIT = {
  keyPrefix: "api-private-tool-access",
  limit: 8,
  windowMs: 5 * 60_000,
  requirePersistentBackend: true,
};

function errorResponse(status: number, errorCode: string, message: string) {
  return Response.json(
    { message, errorCode },
    { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache" } },
  );
}

export async function POST(req: Request) {
  const rateLimitError = await enforceRateLimit(req, PRIVATE_TOOL_ACCESS_RATE_LIMIT);

  if (rateLimitError) {
    return rateLimitError;
  }

  let body: unknown;

  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "invalid_json", "请求格式不正确。");
  }

  if (!body || typeof body !== "object" || !("key" in body)) {
    return errorResponse(400, "invalid_request", "请求格式不正确。");
  }
  // Clients from before the scope split may request the finance beta only.
  const scope = "scope" in body ? body.scope : "finance:profit-structure";
  if (!isPrivateToolScope(scope)) return errorResponse(400, "invalid_scope", "工具无效。");
  if (!isPrivateToolAccessConfigured(scope)) {
    return errorResponse(503, "access_not_configured", "该工具的访问验证暂未启用。");
  }
  if (!isPrivateToolAccessKeyValid(scope, body.key)) {
    return errorResponse(401, "access_denied", "访问码不正确。");
  }

  const token = createPrivateToolAccessToken(scope);
  const expiresAt = getPrivateToolAccessTokenExpiry(token);

  return Response.json(
    {
      token,
      expiresAt: expiresAt?.toISOString() ?? null,
    },
    { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } },
  );
}
