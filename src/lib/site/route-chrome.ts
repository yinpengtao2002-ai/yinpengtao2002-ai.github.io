/**
 * Route chrome policy: the one place that decides which global UI the root
 * layout draws around a route.
 *
 * - navigation:  the floating site navigation (SiteNavigation)
 * - assistant:   the site AI assistant (ChatWidget)
 * - decorations: purely decorative effects such as the mouse trail
 *
 * Rules are checked in order and the first match wins.
 * - `exact` matches one page only, with or without the trailing slash.
 * - `prefixes` match the raw pathname with `startsWith`, so a prefix also
 *   covers sibling routes that extend it.
 * - `below` matches pages nested under a section but not the section index
 *   itself, with or without the trailing slash.
 *
 * A new full-screen tool only needs a rule here. Private routes keep the
 * default chrome and stay out of this file, so it never becomes a discovery
 * surface. Keep this module free of path aliases so `node --test` can import it.
 */

import { withoutTrailingSlash } from "./paths.ts";

export type RouteChrome = {
    readonly navigation: boolean;
    readonly assistant: boolean;
    readonly decorations: boolean;
};

type RouteChromeMatcher =
    | { readonly exact: string }
    | { readonly prefixes: readonly string[] }
    | { readonly below: string };

export type RouteChromeRule = RouteChromeMatcher & {
    readonly name: string;
    readonly chrome: RouteChrome;
};

export const DEFAULT_ROUTE_CHROME: RouteChrome = Object.freeze({
    navigation: true,
    assistant: true,
    decorations: true,
});

export const ROUTE_CHROME_RULES: readonly RouteChromeRule[] = Object.freeze([
    {
        // The homepage stage draws its own navigation in the colour of each scene.
        name: "home",
        exact: "/",
        chrome: { navigation: false, assistant: true, decorations: false },
    },
    {
        // Full-screen finance workbenches bring their own console and back button.
        name: "finance-workbench",
        prefixes: [
            "/finance/business-analysis",
            "/finance/margin-analysis",
            "/finance/monthly-trend",
            "/finance/profit-structure",
            "/finance/sensitivity-analysis",
        ],
        chrome: { navigation: false, assistant: true, decorations: false },
    },
    {
        // The finance AI assistant is its own chat surface, so the site assistant steps aside.
        name: "finance-ai-assistant",
        prefixes: ["/finance/finance-ai-assistant", "/tools/finance-ai-assistant"],
        chrome: { navigation: true, assistant: false, decorations: false },
    },
    {
        name: "study-cards",
        prefixes: ["/tools/study-cards"],
        chrome: { navigation: false, assistant: true, decorations: false },
    },
    {
        // Immersive apps own the whole viewport.
        name: "immersive-app",
        prefixes: ["/tools/goalkeeper-landscape", "/tools/subtitle-workbench"],
        chrome: { navigation: false, assistant: false, decorations: false },
    },
    {
        // Article pages use the reader's own back navigation; the index keeps the site navigation.
        name: "thinking-lab-article",
        below: "/thinking-lab",
        chrome: { navigation: false, assistant: true, decorations: true },
    },
]);

export function routeChromeRuleMatches(rule: RouteChromeRule, pathname: string) {
    if ("exact" in rule) {
        return withoutTrailingSlash(pathname) === withoutTrailingSlash(rule.exact);
    }
    if ("prefixes" in rule) {
        return rule.prefixes.some((prefix) => pathname.startsWith(prefix));
    }
    return withoutTrailingSlash(pathname).startsWith(`${rule.below}/`);
}

export function getRouteChromeRule(pathname: string | null | undefined) {
    const path = pathname || "/";
    return ROUTE_CHROME_RULES.find((rule) => routeChromeRuleMatches(rule, path));
}

export function getRouteChrome(pathname: string | null | undefined): RouteChrome {
    return getRouteChromeRule(pathname)?.chrome ?? DEFAULT_ROUTE_CHROME;
}
