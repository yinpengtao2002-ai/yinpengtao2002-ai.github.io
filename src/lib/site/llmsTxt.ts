/**
 * Builds /llms.txt (https://llmstxt.org): a plain Markdown map of the site for AI answer
 * engines. It is derived from the same registries as the sitemap, so new models, tools and
 * articles appear without edits here. Relative imports keep this loadable by `node --test`.
 */
import { financeContent, thinkingContent, type ContentItem } from "../data/generated/content.ts";
import { hostedToolContent } from "../data/thinkingLabContent.ts";
import { isIndexableFinanceHref } from "../finance/modelRegistry.ts";
import { SITE_DESCRIPTION, SITE_NAME, SITE_NAME_WITH_ZH, SITE_PROFILES, sitePageUrl } from "./config.ts";

function linkLine(item: Pick<ContentItem, "title" | "href" | "description">) {
    const description = item.description?.trim();
    return `- [${item.title}](${sitePageUrl(item.href)})${description ? `: ${description}` : ""}`;
}

export function buildLlmsTxt() {
    const articles = [...thinkingContent].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    return [
        `# ${SITE_NAME}`,
        "",
        `> ${SITE_DESCRIPTION}`,
        "",
        `${SITE_NAME_WITH_ZH}是一名财务 BP，这个网站收录作者自己搭建的财务模型、在线工具和文章。财务模型都可以在浏览器里直接打开，自带示例数据，大部分支持上传自己的经营明细底表。`,
        "",
        "## 财务模型",
        "",
        `- [财务模型库](${sitePageUrl("/finance")}): 全部财务模型的入口。`,
        ...financeContent.filter((item) => isIndexableFinanceHref(item.href)).map(linkLine),
        "",
        "## 工具",
        "",
        ...hostedToolContent.map(linkLine),
        "",
        "## 文章",
        "",
        `- [工具与思考](${sitePageUrl("/thinking-lab")}): 全部文章和工具的入口。`,
        ...articles.map(linkLine),
        "",
        "## 关于作者",
        "",
        `- [首页](${sitePageUrl("/")}): 作者简介与联系方式。`,
        ...SITE_PROFILES.map((url) => `- ${url}`),
        "",
    ].join("\n");
}
