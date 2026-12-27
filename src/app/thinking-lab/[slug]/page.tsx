import { getThinkingBySlug, thinkingContent } from "@/lib/data/generated/content";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ArticleReader from "@/components/content/ArticleReader";
import JsonLd from "@/components/seo/JsonLd";
import { sitePageUrl } from "@/lib/site/config";
import { articleJsonLd, dateUpdateMeta } from "@/lib/site/structuredData";

export const dynamicParams = false;

interface PageProps {
  params: Promise<{
    slug: string;
  }>;
}

export function generateStaticParams() {
  return thinkingContent.flatMap((item) => [
    { slug: item.slug },
    ...(item.aliases || []).map((slug) => ({ slug })),
  ]);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = getThinkingBySlug(slug);

  if (!article) {
    return {
      title: "文章未找到",
      robots: { index: false, follow: true },
    };
  }

  return {
    title: article.title,
    description: article.description,
    alternates: {
      canonical: article.href,
    },
    other: dateUpdateMeta(article.date),
    openGraph: {
      title: article.title,
      description: article.description,
      url: sitePageUrl(article.href),
      type: "article",
      ...(article.date ? { publishedTime: article.date } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: article.title,
      description: article.description,
    },
  };
}

export default async function ThinkingArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const article = getThinkingBySlug(slug);

  if (!article) {
    notFound();
  }

  return (
    <>
      <JsonLd data={articleJsonLd(article)} />
      <ArticleReader
        article={article}
        sectionLabel="Tools & Thinking"
        backHref="/thinking-lab#articles"
      />
    </>
  );
}
