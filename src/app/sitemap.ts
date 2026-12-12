import type { MetadataRoute } from "next";
import { financeContent, thinkingContent } from "../lib/data/generated/content.ts";
import { hostedToolContent } from "../lib/data/thinkingLabContent.ts";
import { siteUrl } from "../lib/site/config.ts";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPages: MetadataRoute.Sitemap = [
    { url: siteUrl("/"), priority: 1.0 },
    { url: siteUrl("/finance"), priority: 0.9 },
    { url: siteUrl("/thinking-lab"), priority: 0.8 },
    ...hostedToolContent.map((tool) => ({ url: siteUrl(tool.href), priority: 0.7 })),
    {
      url: siteUrl("/finance/finance-ai-assistant/demo"),
      changeFrequency: "monthly",
      priority: 0.72,
    },
  ];

  // Finance models come from the model registry and articles from Notion, both via generated content.
  const dynamicPages: MetadataRoute.Sitemap = [
    ...financeContent,
    ...thinkingContent,
  ].map((item) => ({
    url: siteUrl(item.href),
    ...(item.date ? { lastModified: new Date(item.date) } : {}),
    priority: item.href.startsWith("/finance/") ? 0.85 : 0.75,
  }));

  return [...staticPages, ...dynamicPages];
}
