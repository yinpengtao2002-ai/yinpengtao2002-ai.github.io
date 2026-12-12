import type { ContentItem } from "./generated/content.ts";

/**
 * What the Tools & Thinking index shows for a `?category=` value. Pure so the
 * static page, its client wrapper and the tests all share one definition.
 */

export const THINKING_CATEGORY_ORDER = ["全部", "AI创作", "思考记录"];
export const THINKING_ALL_CATEGORY = "全部";
/** Not a filter chip: `?category=工具` lists the quick tools first. */
export const THINKING_TOOLS_CATEGORY = "工具";

/** Only the fields the index renders, so article bodies stay out of the client payload. */
export type ThinkingLabEntry = Pick<ContentItem, "slug" | "title" | "description" | "href" | "source" | "legacyCategory">;

export function toThinkingLabEntry({ slug, title, description, href, source, legacyCategory }: ContentItem): ThinkingLabEntry {
  return { slug, title, description, href, source, legacyCategory };
}

export function getDisplayCategory(item: Pick<ContentItem, "source" | "legacyCategory">) {
  if (item.source === "hosted-tool") {
    return THINKING_TOOLS_CATEGORY;
  }

  if (item.legacyCategory === "ai") {
    return "AI创作";
  }

  if (item.legacyCategory === "finance" || item.legacyCategory === "essays") {
    return "思考记录";
  }

  return "思考记录";
}

export function resolveThinkingLabView(entries: ThinkingLabEntry[], requestedCategory: string | null | undefined = THINKING_ALL_CATEGORY) {
  const toolItems = entries.filter((item) => item.source === "hosted-tool");
  const contentItems = entries.filter((item) => item.source !== "hosted-tool");
  const countFor = (category: string) => category === THINKING_ALL_CATEGORY
    ? contentItems.length
    : contentItems.filter((item) => getDisplayCategory(item) === category).length;
  const categories = THINKING_CATEGORY_ORDER
    .filter((category) => category === THINKING_ALL_CATEGORY || countFor(category) > 0)
    .map((name) => ({ name, count: countFor(name) }));
  const requested = requestedCategory ?? THINKING_ALL_CATEGORY;
  const activeCategory = categories.some(({ name }) => name === requested) ? requested : THINKING_ALL_CATEGORY;
  const visibleArticles = activeCategory === THINKING_ALL_CATEGORY
    ? contentItems
    : contentItems.filter((item) => getDisplayCategory(item) === activeCategory);

  return {
    toolItems,
    categories,
    activeCategory,
    toolsFirst: requested === THINKING_TOOLS_CATEGORY,
    visibleArticles,
  };
}
