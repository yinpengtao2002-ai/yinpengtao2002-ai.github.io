import type { MetadataRoute } from "next";
import { financeContent, thinkingContent } from "../lib/data/generated/content.ts";
import { hostedToolContent, subtitleWorkbenchContent } from "../lib/data/thinkingLabContent.ts";
import { isIndexableFinanceHref } from "../lib/finance/modelRegistry.ts";
import { sitePageUrl } from "../lib/site/config.ts";

export const dynamic = "force-static";

/** Tool routes that only redirect off-site; a sitemap must list pages this origin serves itself. */
const OFFSITE_TOOL_HREFS = new Set([subtitleWorkbenchContent.href]);

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPages: MetadataRoute.Sitemap = [
    { url: sitePageUrl("/"), priority: 1.0 },
    { url: sitePageUrl("/finance"), priority: 0.9 },
    { url: sitePageUrl("/thinking-lab"), priority: 0.8 },
    ...hostedToolContent
      .filter((tool) => !OFFSITE_TOOL_HREFS.has(tool.href))
      .map((tool) => ({ url: sitePageUrl(tool.href), priority: 0.7 })),
    {
      url: sitePageUrl("/finance/finance-ai-assistant/demo"),
      changeFrequency: "monthly",
      priority: 0.72,
    },
  ];

  // Finance models come from the model registry and articles from Notion, both via generated content.
  const dynamicPages: MetadataRoute.Sitemap = [
    ...financeContent.filter((item) => isIndexableFinanceHref(item.href)),
    ...thinkingContent,
  ].map((item) => ({
    url: sitePageUrl(item.href),
    ...(item.date ? { lastModified: new Date(item.date) } : {}),
    priority: item.href.startsWith("/thinking-lab/") ? 0.75 : 0.85,
  }));

  return [...staticPages, ...dynamicPages];
}
