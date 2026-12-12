/**
 * Site-wide constants shared by metadata, the sitemap, article pages and API routes.
 *
 * Keep this module free of path aliases and runtime dependencies so `node --test`
 * can import it directly.
 */

/** Canonical production origin. Vercel is the only supported production target. */
export const SITE_URL = "https://yinpengtao.cn";

/** Absolute URL for a site path, e.g. `siteUrl("/finance")`. The root path maps to the bare origin. */
export function siteUrl(pathname = "/") {
    if (!pathname || pathname === "/") return SITE_URL;
    return `${SITE_URL}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}
