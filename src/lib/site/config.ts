/**
 * Site-wide constants shared by metadata, the sitemap, article pages and API routes.
 *
 * Keep this module free of path aliases and runtime dependencies so `node --test`
 * can import it directly.
 */

/** Canonical production origin. Vercel is the only supported production target. */
export const SITE_URL = "https://yinpengtao.cn";

/** Public display name. */
export const SITE_NAME = "Lucas Yin";

/**
 * Chinese name, shown once in the home footer and repeated in the home title, description and
 * structured data so searches for it (Baidu especially) can find the site. Keep it out of the
 * hero and contact details.
 */
export const SITE_NAME_ZH = "殷鹏焘";

/** Display name with the Chinese name, e.g. for the home title and footer. */
export const SITE_NAME_WITH_ZH = `${SITE_NAME}（${SITE_NAME_ZH}）`;

/**
 * Site-wide description, Chinese first so Chinese-language search engines (Baidu) and
 * AI answer engines can match it, with the English tagline kept for international readers.
 */
export const SITE_DESCRIPTION =
    "Lucas Yin（殷鹏焘）的个人网站：从财务 BP 视角搭建的财务模型、经营分析工具与 AI 实践，以及关于经营、市场和工具的思考。Financial Modeling & AI.";

/** Public profiles that identify the same person, used as schema.org `sameAs`. */
export const SITE_PROFILES = [
    "https://www.linkedin.com/in/lucasyin2002/",
    "https://github.com/yinpengtao2002-ai",
];

/** Absolute URL for a site path, e.g. `siteUrl("/finance")`. The root path maps to the bare origin. */
export function siteUrl(pathname = "/") {
    if (!pathname || pathname === "/") return SITE_URL;
    return `${SITE_URL}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}

/**
 * Absolute URL of a page as the site actually serves it. The site uses `trailingSlash: true`,
 * so `/finance` 308-redirects to `/finance/`; sitemaps, canonicals and llms.txt must list the
 * final address or crawlers (Baidu in particular) waste a hop and may drop the entry.
 * The root stays the bare origin.
 */
export function sitePageUrl(pathname = "/") {
    const url = siteUrl(pathname);
    return url === SITE_URL || url.endsWith("/") ? url : `${url}/`;
}
