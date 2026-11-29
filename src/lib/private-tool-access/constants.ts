export const PRIVATE_TOOL_ACCESS_ENDPOINT = "/api/private-tool-access/";
export const PRIVATE_TOOL_ACCESS_HEADER = "X-Private-Tool-Access";

export type PrivateToolScope = "finance:profit-structure" | "lucas:stock-decision";

export function isPrivateToolScope(value: unknown): value is PrivateToolScope {
  return value === "finance:profit-structure" || value === "lucas:stock-decision";
}
