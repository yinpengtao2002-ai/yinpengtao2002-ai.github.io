import Link from "next/link";
import { ArrowRight, BookOpenCheck, Captions, Gamepad2, Wrench } from "lucide-react";
import type { ContentItem } from "@/lib/data/generated/content";

const THINKING_CATEGORY_ORDER = ["全部", "AI创作", "思考记录"];

const TOOL_SHORT_COPY = {
  "study-cards": "英文文章 → 单词卡",
  "subtitle-workbench": "视频/音频 → 字幕总结",
  "goalkeeper-landscape": "横屏守门挑战",
};

const TOOL_ICONS = {
  "study-cards": BookOpenCheck,
  "subtitle-workbench": Captions,
  "goalkeeper-landscape": Gamepad2,
};

function getDisplayCategory(item: ContentItem) {
  if (item.source === "hosted-tool") {
    return "工具";
  }

  if (item.legacyCategory === "ai") {
    return "AI创作";
  }

  if (item.legacyCategory === "finance" || item.legacyCategory === "essays") {
    return "思考记录";
  }

  return "思考记录";
}

export default function ThinkingLabIndex({ articles, requestedCategory = "全部" }: {
  articles: ContentItem[];
  requestedCategory?: string;
}) {
  const toolItems = articles.filter((item) => item.source === "hosted-tool");
  const contentItems = articles.filter((item) => item.source !== "hosted-tool");
  const categories = THINKING_CATEGORY_ORDER.filter((category) => category === "全部" || categoryCount(category, contentItems) > 0);
  const activeCategory = categories.includes(requestedCategory) ? requestedCategory : "全部";
  const toolsFirst = requestedCategory === "工具";
  const visibleArticles = activeCategory === "全部"
    ? contentItems
    : contentItems.filter((item) => getDisplayCategory(item) === activeCategory);

  return (
    <div className="thinking-index-page">
      <div className="thinking-index-shell">
        <section className="thinking-index-hero">
          <p className="thinking-index-eyebrow">
            TOOLS & THINKING
          </p>
          <h1 className="thinking-index-title">
            工具与思考
          </h1>
          <p className="thinking-index-intro">
            AI 工具、创作片段与思考记录。
          </p>
        </section>

        <div className="thinking-main-grid">
          {toolsFirst && <QuickTools items={toolItems} />}
          <section className="thinking-content-panel" aria-labelledby="thinking-content-title">
            <div className="thinking-panel-head">
              <h2 id="thinking-content-title">思考内容</h2>
              <div className="thinking-filter-chips" aria-label="内容分类">
                {categories.map((category) => (
                  <Link
                    key={category}
                    href={category === "全部" ? "/thinking-lab/" : `/thinking-lab/?category=${encodeURIComponent(category)}`}
                    scroll={false}
                    aria-current={activeCategory === category ? "page" : undefined}
                    className={`thinking-filter-chip${activeCategory === category ? " active" : ""}`}
                  >
                    <span>{category}</span>
                    <span>{categoryCount(category, contentItems)}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="thinking-article-list">
              {visibleArticles.length === 0 && <p>暂无已发布文章。</p>}
              {visibleArticles.map((article) => (
                <article key={article.slug}>
                  <Link href={article.href} className="thinking-article-card">
                    <span className="thinking-article-main">
                      <strong className="thinking-article-title">{article.title}</strong>
                      <span className="thinking-article-desc">{article.description}</span>
                    </span>
                    <span className="thinking-article-type">{getDisplayCategory(article)}</span>
                    <span className="thinking-article-action">
                      阅读 <ArrowRight aria-hidden="true" />
                    </span>
                  </Link>
                </article>
              ))}
            </div>
          </section>

          {!toolsFirst && <QuickTools items={toolItems} />}
        </div>
      </div>
    </div>
  );
}

function QuickTools({ items }: { items: ContentItem[] }) {
  return (
    <aside className="thinking-tools-panel" aria-labelledby="thinking-tools-title">
      <div className="thinking-panel-head compact">
        <h2 id="thinking-tools-title">快捷工具</h2>
      </div>
      <div className="thinking-tool-list">
        {items.map((tool) => {
          const ToolIcon = TOOL_ICONS[tool.slug as keyof typeof TOOL_ICONS] ?? Wrench;
          const toolCopy = TOOL_SHORT_COPY[tool.slug as keyof typeof TOOL_SHORT_COPY] ?? tool.description;
          return (
            <article key={tool.slug}>
              <Link href={tool.href} className="thinking-tool-card">
                <span className="thinking-tool-icon" aria-hidden="true">
                  <ToolIcon aria-hidden="true" />
                </span>
                <span className="thinking-tool-copy">
                  <strong className="thinking-tool-name">{tool.title}</strong>
                  <span className="thinking-tool-desc">{toolCopy}</span>
                </span>
                <span className="thinking-tool-action">
                  {tool.slug === "subtitle-workbench" ? "需工作区密码" : "打开工具"} <ArrowRight aria-hidden="true" />
                </span>
              </Link>
            </article>
          );
        })}
      </div>
    </aside>
  );
}

function categoryCount(category: string, items: ContentItem[]) {
  if (category === "全部") return items.length;
  return items.filter((item) => getDisplayCategory(item) === category).length;
}
