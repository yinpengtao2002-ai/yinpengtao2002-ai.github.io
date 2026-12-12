import { readFile } from "node:fs/promises";

/**
 * The site's own stylesheets. globals.css loads on every page (root layout);
 * each route stylesheet loads after it, only on its route.
 */
export const SITE_STYLESHEETS = {
  globals: { path: "src/app/globals.css", importedBy: ["src/app/layout.tsx"] },
  home: { path: "src/app/home.css", importedBy: ["src/app/page.tsx"], owns: [/^home-/], shared: ["home-shell", "home-nav-active-pill"] },
  notFound: { path: "src/app/not-found.css", importedBy: ["src/app/not-found.tsx"], owns: [/^not-found-/] },
  studyCards: { path: "src/app/tools/study-cards/study-cards.css", importedBy: ["src/app/tools/study-cards/layout.tsx"], owns: [/^study-/] },
  article: { path: "src/app/thinking-lab/[slug]/article.css", importedBy: ["src/app/thinking-lab/[slug]/layout.tsx"], owns: [/^article-/, /^notion-/, /^mermaid-/] },
  financeAi: { path: "src/app/finance/finance-ai-assistant/finance-ai.css", importedBy: ["src/app/finance/finance-ai-assistant/layout.tsx"], owns: [/^finance-ai-/] },
  thinkingLab: { path: "src/app/thinking-lab/thinking-lab.css", importedBy: ["src/app/thinking-lab/page.tsx"], owns: [/^thinking-/] },
  financeLibrary: { path: "src/app/finance/finance-library.css", importedBy: ["src/app/finance/page.tsx"], owns: [/^finance-model-/, /^finance-index-/] },
};

export const ROUTE_STYLESHEET_NAMES = Object.keys(SITE_STYLESHEETS).filter((name) => name !== "globals");

export async function readProjectText(path) {
  return readFile(new URL(`../../${path}`, import.meta.url), "utf8");
}

export async function readStylesheet(name) {
  return readProjectText(SITE_STYLESHEETS[name].path);
}

/** What a route loads, in cascade order: globals.css, then the route's own stylesheet. */
export async function readRouteStylesheets(name) {
  return `${await readStylesheet("globals")}\n${await readStylesheet(name)}`;
}

/** Every site stylesheet, globals first: for rules that must hold across all CSS (design tokens). */
export async function readAllSiteStylesheets() {
  const sources = await Promise.all(Object.keys(SITE_STYLESHEETS).map(readStylesheet));
  return sources.join("\n");
}
