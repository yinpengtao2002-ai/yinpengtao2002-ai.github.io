/**
 * Route chrome policy: the one place that decides what the root layout adds
 * to a route. Navigation is not part of it: every page draws its own.
 *
 * - decorations: purely decorative effects such as the mouse trail
 * - transition:  the short fade when a route opens (PageTransition)
 *
 * Rules are checked in order and the first match wins.
 * - `exact` matches one page only, with or without the trailing slash.
 * - `prefixes` match the raw pathname with `startsWith`, so a prefix also
 *   covers sibling routes that extend it.
 *
 * A new full-screen tool only needs a rule here. Private routes keep the
 * default chrome and stay out of this file, so it never becomes a discovery
 * surface. Keep this module free of path aliases so `node --test` can import it.
 */

import { withoutTrailingSlash } from "./paths.ts";

export type RouteChrome = {
    readonly decorations: boolean;
    readonly transition: boolean;
};

type RouteChromeMatcher =
    | { readonly exact: string }
    | { readonly prefixes: readonly string[] };

export type RouteChromeRule = RouteChromeMatcher & {
    readonly name: string;
    readonly chrome: RouteChrome;
};

export const DEFAULT_ROUTE_CHROME: RouteChrome = Object.freeze({
    decorations: true,
    transition: true,
});

export const ROUTE_CHROME_RULES: readonly RouteChromeRule[] = Object.freeze([
    {
        // The homepage stage is a full scene of its own.
        name: "home",
        exact: "/",
        chrome: { decorations: false, transition: false },
    },
    {
        // One sea scene shared by both index pages; it has its own motion.
        name: "finance-sea",
        exact: "/finance",
        chrome: { decorations: false, transition: false },
    },
    {
        name: "thinking-lab-sea",
        exact: "/thinking-lab",
        chrome: { decorations: false, transition: false },
    },
    {
        name: "checkmi-sea",
        exact: "/checkmi",
        chrome: { decorations: false, transition: false },
    },
    {
        // Full-screen finance workbenches bring their own console and back button.
        name: "finance-workbench",
        prefixes: ["/finance/margin-analysis"],
        chrome: { decorations: false, transition: true },
    },
    {
        // Immersive apps own the whole viewport.
        name: "immersive-app",
        prefixes: ["/tools/goalkeeper-landscape", "/tools/subtitle-workbench"],
        chrome: { decorations: false, transition: true },
    },
]);

export function routeChromeRuleMatches(rule: RouteChromeRule, pathname: string) {
    if ("exact" in rule) {
        return withoutTrailingSlash(pathname) === withoutTrailingSlash(rule.exact);
    }
    return rule.prefixes.some((prefix) => pathname.startsWith(prefix));
}

export function getRouteChromeRule(pathname: string | null | undefined) {
    const path = pathname || "/";
    return ROUTE_CHROME_RULES.find((rule) => routeChromeRuleMatches(rule, path));
}

export function getRouteChrome(pathname: string | null | undefined): RouteChrome {
    return getRouteChromeRule(pathname)?.chrome ?? DEFAULT_ROUTE_CHROME;
}
