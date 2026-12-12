import { getStockDecisionHtml } from "../../../../lib/lucas/stock-decision/stockDecisionHtml.ts";
import { hasPrivateToolAccess } from "../../../../lib/security/private-tool-access.ts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  // Authorize here, next to the data. There is no Proxy in front of this route.
  if (!hasPrivateToolAccess(request.headers, "lucas:stock-decision")) {
    return Response.json(
      { error: "access_denied" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const stockDecisionHtml = await getStockDecisionHtml();

  return new Response(stockDecisionHtml, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
