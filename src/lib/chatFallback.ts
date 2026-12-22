import { allDialoguePatterns, defaultResponses } from "@/lib/data/dialoguePatterns";
import { getArticleFallbackFocus } from "@/lib/chatArticleContext";
import type { FinanceModelItem } from "@/lib/finance/modelRegistry";

export const CHAT_API_TIMEOUT_MS = 70000;

const OFFLINE_INDEX_NOTICE = "当前助手暂时不可用，先为你显示相关内容入口。";

export interface LocalContentCard {
    id: number;
    title: string;
    description: string;
    category?: string;
    date: string;
    href: string;
    content?: string;
}

export interface LocalFallbackResult {
    response: string;
    contentCards?: LocalContentCard[];
    cardType?: "finance" | "thinking";
}

function includesAny(text: string, keywords: string[]) {
    return keywords.some((keyword) => text.includes(keyword));
}

function withOfflineNotice(result: LocalFallbackResult, includeOfflineNotice?: boolean) {
    if (!includeOfflineNotice) return result;
    return {
        ...result,
        response: `${OFFLINE_INDEX_NOTICE}\n\n${result.response}`,
    };
}

export function getLocalFallbackResponse(
    input: string,
    financeContent: LocalContentCard[],
    thinkingContent: LocalContentCard[] = [],
    options: { includeOfflineNotice?: boolean; currentFinanceModel?: FinanceModelItem; currentThinkingArticle?: LocalContentCard } = {}
): LocalFallbackResult {
    const lower = input.toLowerCase().trim();
    const currentFinanceModel = options.currentFinanceModel;
    const currentThinkingArticle = options.currentThinkingArticle;

    if (
        currentFinanceModel &&
        includesAny(lower, ["当前", "这个", "本模型", "怎么用", "使用", "上传", "数据", "图表", "指标", "解释", "字段", "步骤", "误区", "适用", "场景"])
    ) {
        const guide = currentFinanceModel.aiGuide;
        const fieldSummary = guide.fields.map((field) => `${field.name}：${field.description}`).join("；");
        const pitfallSummary = guide.pitfalls.join("；");
        return withOfflineNotice({
            response: [
                `你现在打开的是 [${currentFinanceModel.title}](${currentFinanceModel.href})。${guide.purpose}`,
                `适用场景：${guide.scenarios.join("；")}`,
                `一般可以这样用：${guide.steps.join("；")}`,
                `字段可以这样理解：${fieldSummary}`,
                `常见误区：${pitfallSummary}`,
                `示例数据：${guide.sampleData}`,
                "如果要做具体数据判断，可以把关键指标、截图或数据摘要发给我；我也可以先帮你整理图表阅读顺序和汇报框架。",
            ].join("\n\n"),
        }, options.includeOfflineNotice);
    }

    if (
        currentThinkingArticle &&
        includesAny(lower, ["当前", "这篇", "文章", "总结", "核心", "观点", "讲什么", "内容", "段落", "逻辑", "方法", "提炼", "相关"])
    ) {
        const articleFocus = getArticleFallbackFocus(currentThinkingArticle);
        return withOfflineNotice({
            response: [
                `你现在打开的是 [${currentThinkingArticle.title}](${currentThinkingArticle.href})。${currentThinkingArticle.description}`,
                articleFocus,
                "我可以帮你概括核心观点、解释段落逻辑、提炼方法，也可以继续关联到站内财务模型或其他思考文章。",
            ].filter(Boolean).join("\n\n"),
        }, options.includeOfflineNotice);
    }

    if (includesAny(lower, ["lucas", "卢卡斯", "站长", "博主", "作者"])) {
        return withOfflineNotice({
            response: "Lucas Yin 关注经营分析、财务模型和 AI 工作流。你可以先看 [财务模型](/finance)，也可以进入 [工具与思考](/thinking-lab)。",
        }, options.includeOfflineNotice);
    }

    if (includesAny(lower, ["预算", "验收", "经营看板", "budget"])) {
        const cards = financeContent.filter((item) => item.href === "/design");
        return withOfflineNotice({
            response: "部门预算可以看 [部门预算看板](/design)。它按年度、专业组和项目查看预算与实绩，并能沿预算条目往下追到合同和验收流水。",
            contentCards: cards.length > 0 ? cards : undefined,
            cardType: cards.length > 0 ? "finance" : undefined,
        }, options.includeOfflineNotice);
    }

    if (includesAny(lower, ["单车", "边际", "归因", "结构效应", "费率效应", "变动分析", "margin"])) {
        const cards = financeContent.filter((item) => item.href.includes("margin-analysis") || item.title.includes("单车"));
        return withOfflineNotice({
            response: "你要找的是 [单车指标变动归因模型](/finance/margin-analysis)。它用于上传两期财务数据，并按用户选择的分析维度拆解结构效应和费率效应；在用户设置中填写“边际”时会识别为单车边际。",
            contentCards: cards.length > 0 ? cards : undefined,
            cardType: cards.length > 0 ? "finance" : undefined,
        }, options.includeOfflineNotice);
    }

    if (includesAny(lower, ["图表", "趋势", "画图", "chart"])) {
        const cards = financeContent.filter((item) => item.href === "/charts");
        return withOfflineNotice({
            response: "做图可以用 [图表制作工具](/charts)。从 Excel 粘贴数据，选一种图表，改好标题和颜色后导出高清 PNG。",
            contentCards: cards.length > 0 ? cards : undefined,
            cardType: cards.length > 0 ? "finance" : undefined,
        }, options.includeOfflineNotice);
    }

    if (includesAny(lower, ["bc", "经济性", "生命周期", "敏感性", "利润", "测算", "预测"])) {
        const cards = financeContent.filter((item) => item.href === "/checkmi");
        return withOfflineNotice({
            response: "利润测算可以用 [BC 经济性分析](/checkmi)。上传单款车型的损益表，就能测算全周期的净收入、毛利和 EBIT，并对比不同经营假设。",
            contentCards: cards.length > 0 ? cards : undefined,
            cardType: cards.length > 0 ? "finance" : undefined,
        }, options.includeOfflineNotice);
    }

    if (includesAny(lower, ["ai", "人工智能", "见闻", "chatgpt", "llm", "openai", "gpt", "claude"])) {
        if (thinkingContent.length === 0) {
            return withOfflineNotice({ response: "【工具与思考】暂时还没有内容，敬请期待。" }, options.includeOfflineNotice);
        }
        return withOfflineNotice({
            response: "这些是【工具与思考】里可以先看的内容：",
            contentCards: thinkingContent,
            cardType: "thinking",
        }, options.includeOfflineNotice);
    }

    if (includesAny(lower, ["月光渡口", "渡口", "老陈", "苏晴", "小说", "随笔", "日常随笔", "essays", "essay"])) {
        const cards = thinkingContent.filter((item) => (
            item.title.includes("月光渡口") ||
            item.href.includes("moonlight-ferry") ||
            item.title.includes("随笔") ||
            item.description.includes("随笔")
        ));
        const ferry = cards.find((item) => item.href === "/thinking-lab/moonlight-ferry");
        return withOfflineNotice({
            response: ferry
                ? `你要找的是 [${ferry.title}](${ferry.href})。它属于【工具与思考】里的个人写作样本。`
                : cards.length ? "这些是【工具与思考】里已发布的写作片段。" : "【工具与思考】暂时没有匹配内容。",
            contentCards: cards.length > 0 ? cards : thinkingContent,
            cardType: "thinking",
        }, options.includeOfflineNotice);
    }

    if (includesAny(lower, ["财务", "建模", "模型", "金融", "finance", "估值", "驾驶舱"])) {
        if (financeContent.length === 0) {
            return withOfflineNotice({ response: "【财务模型】暂时还没有内容，敬请期待。" }, options.includeOfflineNotice);
        }
        return withOfflineNotice({
            response: "这些是【财务模型】里目前可以使用的模型和工具：",
            contentCards: financeContent,
            cardType: "finance",
        }, options.includeOfflineNotice);
    }

    if (includesAny(lower, ["文章", "内容", "有什么", "推荐", "目录", "网站", "看什么", "入口", "板块"])) {
        return withOfflineNotice({
            response: "你可以先看两个入口：[财务模型](/finance) 和 [工具与思考](/thinking-lab)。如果想直接体验工具，可以先打开 [单车指标变动归因模型](/finance/margin-analysis)。",
        }, options.includeOfflineNotice);
    }

    for (const pattern of allDialoguePatterns) {
        if (pattern.keywords.some((keyword) => lower.includes(keyword))) {
            return withOfflineNotice({
                response: pattern.responses[Math.floor(Math.random() * pattern.responses.length)],
            }, options.includeOfflineNotice);
        }
    }

    return withOfflineNotice({
        response: defaultResponses[Math.floor(Math.random() * defaultResponses.length)],
    }, options.includeOfflineNotice);
}
