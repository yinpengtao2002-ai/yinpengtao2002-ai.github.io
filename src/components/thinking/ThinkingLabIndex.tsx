import Link from "next/link";
import { ArrowRight, BookOpenCheck, Captions, Gamepad2, Wrench } from "lucide-react";
import {
  getDisplayCategory,
  resolveThinkingLabView,
  THINKING_ALL_CATEGORY,
  type ThinkingLabEntry,
} from "@/lib/data/thinkingLabView";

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

/**
 * Renders on the server as the static page (every category) and again in the
 * client once `?category=` is known. The `data-thinking-category` attributes let
 * ThinkingLabCategoryPrepaint apply the same filter to the static HTML before
 * first paint.
 */
export default function ThinkingLabIndex({ entries, requestedCategory }: {
  entries: ThinkingLabEntry[];
  requestedCategory?: string | null;
}) {
  const { toolItems, categories, activeCategory, toolsFirst, visibleArticles } = resolveThinkingLabView(entries, requestedCategory);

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
                {categories.map(({ name, count }) => (
                  <Link
                    key={name}
                    href={name === THINKING_ALL_CATEGORY ? "/thinking-lab/" : `/thinking-lab/?category=${encodeURIComponent(name)}`}
                    scroll={false}
                    aria-current={activeCategory === name ? "page" : undefined}
                    className={`thinking-filter-chip${activeCategory === name ? " active" : ""}`}
                    data-thinking-category={name}
                  >
                    <span>{name}</span>
                    <span>{count}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="thinking-article-list">
              {visibleArticles.length === 0 && <p>暂无已发布文章。</p>}
              {visibleArticles.map((article) => (
                <article key={article.slug} data-thinking-category={getDisplayCategory(article)}>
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

function QuickTools({ items }: { items: ThinkingLabEntry[] }) {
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
