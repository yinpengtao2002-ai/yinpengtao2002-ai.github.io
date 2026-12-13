/**
 * schema.org JSON-LD builders. Search engines and AI answer engines read these to tie the
 * site, its author and its articles together. Relative imports keep this loadable by `node --test`.
 */
import { SITE_DESCRIPTION, SITE_NAME, SITE_NAME_ZH, SITE_PROFILES, SITE_URL, sitePageUrl, siteUrl } from "./config.ts";

const PERSON_ID = `${SITE_URL}/#person`;
const WEBSITE_ID = `${SITE_URL}/#website`;
const SOCIAL_IMAGE = siteUrl("/images/og/lucas-yin-financial-modeling-ai.png");

type JsonLdNode = Record<string, unknown>;

export function personJsonLd(): JsonLdNode {
    return {
        "@type": "Person",
        "@id": PERSON_ID,
        name: SITE_NAME,
        alternateName: SITE_NAME_ZH,
        url: sitePageUrl("/"),
        jobTitle: "财务 BP",
        description: "从财务 BP 视角搭建财务模型、经营分析工具，并实践 AI 在财务分析中的应用。",
        knowsAbout: ["财务建模", "经营分析", "预算分析", "利润归因", "AI 工具"],
        sameAs: SITE_PROFILES,
    };
}

export function websiteJsonLd(): JsonLdNode {
    return {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        url: sitePageUrl("/"),
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: "zh-CN",
        author: { "@id": PERSON_ID },
        publisher: { "@id": PERSON_ID },
    };
}

/** Home page graph: the site and the person behind it. */
export function homeJsonLd(): JsonLdNode {
    return {
        "@context": "https://schema.org",
        "@graph": [websiteJsonLd(), personJsonLd()],
    };
}

type ArticleInput = {
    title: string;
    description: string;
    href: string;
    date?: string;
};

export function articleJsonLd(article: ArticleInput): JsonLdNode {
    const url = sitePageUrl(article.href);
    return {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: article.title,
        description: article.description,
        url,
        mainEntityOfPage: url,
        ...(article.date ? { datePublished: article.date } : {}),
        inLanguage: "zh-CN",
        image: SOCIAL_IMAGE,
        author: { "@type": "Person", "@id": PERSON_ID, name: SITE_NAME, url: sitePageUrl("/") },
        publisher: { "@type": "Person", "@id": PERSON_ID, name: SITE_NAME },
        isPartOf: { "@id": WEBSITE_ID },
    };
}

/** Serializes JSON-LD for an inline script, escaping `<` so content can never close the tag. */
export function serializeJsonLd(data: JsonLdNode) {
    return JSON.stringify(data).replace(/</g, "\\u003c");
}
