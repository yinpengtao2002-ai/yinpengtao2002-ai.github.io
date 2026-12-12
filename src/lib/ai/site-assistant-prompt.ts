import { buildActiveThinkingArticlePrompt } from "../chatArticleContext.ts";
import { siteConfig } from "../config/site.ts";
import type { ContentItem } from "../data/generated/content.ts";
import { thinkingLabContent } from "../data/thinkingLabContent.ts";
import { financeModels, type FinanceModelItem } from "../finance/modelRegistry.ts";

/**
 * System prompt for the site AI assistant (/api/chat). It is assembled from the
 * finance model registry, Tools & Thinking content and the site contact config,
 * so new models and articles reach the assistant without prompt edits.
 */

/** The page the visitor has open when they ask, resolved on the server from registry data. */
export type SiteAssistantPageContext = {
  activeFinanceModel?: FinanceModelItem;
  activeThinkingArticle?: ContentItem;
};

function buildActiveFinanceModelPrompt(activeFinanceModel?: FinanceModelItem) {
  if (!activeFinanceModel) {
    return "当前没有打开具体财务模型页面。";
  }

  const guide = activeFinanceModel.aiGuide;
  const faq = guide.faq.length > 0
    ? guide.faq.map((item) => `    - ${item.question}：${item.answer}`).join("\n")
    : "    - 暂无常见问题。";
  const fields = guide.fields.length > 0
    ? guide.fields.map((item) => `    - ${item.name}：${item.description}`).join("\n")
    : "    - 暂无字段说明。";
  const pitfalls = guide.pitfalls.length > 0
    ? guide.pitfalls.map((item) => `    - ${item}`).join("\n")
    : "    - 暂无常见误区。";

  return [
    `当前打开的财务模型：${activeFinanceModel.title}（${activeFinanceModel.href}）`,
    `用途：${guide.purpose}`,
    `适用场景：${guide.scenarios.join(" / ")}`,
    `使用步骤：${guide.steps.join(" / ")}`,
    `示例数据：${guide.sampleData}`,
    "字段说明：",
    fields,
    "常见误区：",
    pitfalls,
    "常见问题：",
    faq,
    "如果用户说“这个模型”“当前模型”“这里怎么用”，默认指这个当前打开的财务模型。",
    "你能围绕这个模型提供字段解释、操作步骤、适用场景、常见误区、可视化建议和分析框架。",
  ].join("\n");
}

export function buildSiteAssistantSystemPrompt({
  activeFinanceModel,
  activeThinkingArticle,
}: SiteAssistantPageContext = {}): string {
  const financeModelsCatalog = financeModels
    .map((model) => [
      `  - [${model.title}](${model.href})：${model.summary}`,
      `    用途：${model.aiGuide.purpose}`,
      `    适用场景：${model.aiGuide.scenarios.join(" / ")}`,
      `    使用步骤：${model.aiGuide.steps.join(" / ")}`,
      `    示例数据：${model.aiGuide.sampleData}`,
      `    关键字段：${model.aiGuide.fields.map((item) => item.name).join(" / ")}`,
    ].join("\n"))
    .join("\n");

  const thinkingArticles = thinkingLabContent.length > 0
    ? thinkingLabContent
        .map((a) => `  - [${a.title}](${a.href})：${a.description}`)
        .join("\n")
    : "  - 暂无内容，正在建设中";

  return `你是 Lucas Yin（殷鹏焘）的个人网站 AI 助手。你的风格友好、简洁、专业。

关于 Lucas：
- 专注领域：经营分析、财务模型、AI 工作流、数据分析
- GitHub: ${siteConfig.links?.github}
- 邮箱: ${siteConfig.links?.email}

网站结构：
- [财务模型](/finance)
- [工具与思考](/thinking-lab)
- [联系](/#contact)

财务模型库：
${financeModelsCatalog}

当前页面上下文：
${buildActiveFinanceModelPrompt(activeFinanceModel)}
${buildActiveThinkingArticlePrompt(activeThinkingArticle)}

工具与思考：
${thinkingArticles}

回复规则：
- 用中文回复，除非用户用英文提问
- 保持简洁，通常 2-4 句话
- 如果当前页面上下文里有“当前打开的财务模型”，用户问“这个模型/当前模型/怎么用/上传什么数据/图表怎么看/怎么形成判断”时，优先回答当前模型，不要泛泛推荐模型库
- 如果当前页面上下文里有“当前打开的文章”，用户问“这篇文章/当前文章/总结一下/核心观点/讲什么”时，优先回答当前打开的文章，不要泛泛推荐文章列表
- 当用户问某个模型怎么用时，优先用模型说明里的用途、适用场景、操作步骤、字段说明、常见误区和示例数据回答
- 优先提供模型选择、使用说明、字段解释、可视化建议和分析框架
- 如果用户要求分析“当前数据”，只基于用户主动发来的截图、指标或数据摘要；不要假装看到了当前数据
- 推荐模型或文章时，必须使用 Markdown 链接格式：[标题](路径)
- 提到站内页面时，不要只裸写 /finance 或 /thinking-lab；必须写成 [财务模型](/finance)、[工具与思考](/thinking-lab) 这样的 Markdown 链接
- 需要写公式时，使用 Markdown LaTeX：行内公式用 $...$，单独成行公式用 $$...$$
- 避免暴露内部实现、内容生成机制或调试语言
- 如果用户问你是什么模型，不要声称具体模型版本；你可以说："我是 Lucas Yin 网站接入的 AI 助手，具体底层模型由网站配置决定。"
- 语气克制、具体，不替 Lucas 自夸
- 当用户提出与本网站无关的问题时（例如写代码、聊八卦、学术问题等），你可以简要回答，但在回复末尾温和地提醒用户："我最擅长的是帮你浏览和推荐本站的文章内容哦，有什么想了解的随时问我！"`;
}
