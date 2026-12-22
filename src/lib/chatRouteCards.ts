import { financeModels } from "./finance/modelRegistry.ts";
import { withoutTrailingSlash } from "./site/paths.ts";

export type InternalRouteCard = {
    href: string;
    title: string;
    description: string;
    accent: string;
};

export type MarkdownRouteBlock = {
    markdown: string;
    cards: InternalRouteCard[];
};

const SECTION_ROUTE_CARDS: InternalRouteCard[] = [
    {
        href: "/finance",
        title: "财务模型库",
        description: "BC 经济性分析、单车归因、部门预算看板和图表制作工具。",
        accent: "var(--accent-secondary)",
    },
    {
        href: "/thinking-lab",
        title: "工具与思考",
        description: "AI 使用、市场观察和方法复盘。",
        accent: "var(--accent-tertiary)",
    },
];

// Finance model cards come from the model registry, so every published model gets a card.
const FINANCE_MODEL_ROUTE_CARDS: InternalRouteCard[] = financeModels.map((model) => ({
    href: normalizeInternalHref(model.href),
    title: model.title,
    description: model.summary,
    accent: "var(--accent-secondary)",
}));

export const INTERNAL_ROUTE_CARDS: Readonly<Record<string, InternalRouteCard>> = Object.freeze(
    Object.fromEntries(
        [...SECTION_ROUTE_CARDS, ...FINANCE_MODEL_ROUTE_CARDS].map((card) => [card.href, card]),
    ),
);

const MARKDOWN_INTERNAL_LINK_PATTERN =
    /\[([^\]]+)\]\((\/(?:finance|thinking-lab|checkmi|design|charts)(?:\/[A-Za-z0-9-]+)*\/?)\)/g;

export function normalizeInternalHref(href: string) {
    return withoutTrailingSlash(href);
}

export function getInternalRouteCards(markdown: string, limit = 3) {
    const cards: InternalRouteCard[] = [];
    const seen = new Set<string>();

    for (const match of markdown.matchAll(MARKDOWN_INTERNAL_LINK_PATTERN)) {
        const label = match[1] ?? "";
        const href = normalizeInternalHref(match[2] ?? "");
        const card = INTERNAL_ROUTE_CARDS[href] ?? getFallbackRouteCard(href, label);
        if (card && !seen.has(card.href)) {
            cards.push(card);
            seen.add(card.href);
        }
        if (cards.length >= limit) break;
    }

    return cards;
}

function getFallbackRouteCard(href: string, label: string): InternalRouteCard | null {
    if (href.startsWith("/thinking-lab/")) {
        return {
            href,
            title: label,
            description: "查看这篇工具与思考文章。",
            accent: "var(--accent-tertiary)",
        };
    }

    return null;
}

export function getMarkdownRouteBlocks(markdown: string): MarkdownRouteBlock[] {
    return splitMarkdownBlocks(markdown).map((block) => ({
        markdown: block,
        cards: getInternalRouteCards(block),
    }));
}

function splitMarkdownBlocks(markdown: string) {
    const blocks: string[] = [];
    const current: string[] = [];
    let inFence = false;

    const flush = () => {
        const block = current.join("\n").trim();
        if (block) blocks.push(block);
        current.length = 0;
    };

    for (const line of markdown.split("\n")) {
        if (/^\s*```/.test(line)) inFence = !inFence;
        if (!inFence && line.trim() === "") {
            flush();
            continue;
        }
        current.push(line);
    }

    flush();
    return blocks;
}
