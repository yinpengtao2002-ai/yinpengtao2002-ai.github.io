/**
 * Path helpers shared by client and server code. The site uses `trailingSlash: true`,
 * so pathnames arrive as `/finance/` while registries store `/finance`.
 */

/** `/finance/` becomes `/finance`; the root stays `/`. */
export function withoutTrailingSlash(pathname: string) {
    return pathname.replace(/\/+$/, "") || "/";
}
