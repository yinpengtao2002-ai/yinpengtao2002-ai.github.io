// Relative import keeps this module loadable by `node --test` (the sitemap test imports it).
import { thinkingContent, type ContentItem } from "./generated/content.ts";
import { withoutTrailingSlash } from "../site/paths.ts";

export const subtitleWorkbenchContent: ContentItem = {
  id: 9001,
  slug: "subtitle-workbench",
  title: "视频字幕与总结工作台",
  description: "把 B站、小红书视频或本地音视频转换成字幕与总结材料。",
  date: "2026-05-11",
  category: "工具",
  href: "/tools/subtitle-workbench",
  content: "",
  source: "hosted-tool",
};

export const studyCardsContent: ContentItem = {
  id: 9002,
  slug: "study-cards",
  title: "AI 单词卡",
  description: "把英文文章或单词清单转换成可以逐张背诵的单词卡。",
  date: "2026-06-02",
  category: "工具",
  href: "/tools/study-cards",
  content: "",
  source: "hosted-tool",
};

export const goalkeeperLandscapeContent: ContentItem = {
  id: 9003,
  slug: "goalkeeper-landscape",
  title: "守门小游戏",
  description: "横屏 3D 守门游戏，有点球大战，也有守门和射门训练。",
  date: "2026-07-07",
  category: "工具",
  href: "/tools/goalkeeper-landscape",
  content: "",
  source: "hosted-tool",
};

/**
 * Site-hosted tools listed in Tools & Thinking. This list also feeds the sitemap,
 * so a new public tool needs one entry here (plus a route chrome rule if it is full-screen).
 */
export const hostedToolContent: ContentItem[] = [
  studyCardsContent,
  subtitleWorkbenchContent,
  goalkeeperLandscapeContent,
];

export const thinkingLabContent: ContentItem[] = [
  ...hostedToolContent,
  ...thinkingContent,
];

/**
 * Finds the Tools & Thinking article behind a pathname or legacy alias, with or
 * without the trailing slash. Shared by the chat widget and the chat API.
 */
export function findThinkingLabArticle(
  href: string | null | undefined,
  items: ContentItem[] = thinkingLabContent,
): ContentItem | undefined {
  if (!href) return undefined;
  const path = withoutTrailingSlash(href);
  if (!path.startsWith("/thinking-lab/")) return undefined;

  return items.find((item) => (
    withoutTrailingSlash(item.href) === path ||
    item.aliases?.some((alias) => `/thinking-lab/${alias}` === path)
  ));
}
