import { getThinkingBySlug, thinkingContent } from "@/lib/data/generated/content";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ArticleReader from "@/components/content/ArticleReader";

const BASE_URL = "https://yinpengtao.cn";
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
    openGraph: {
      title: article.title,
      description: article.description,
      url: `${BASE_URL}${article.href}`,
      type: "article",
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
    <ArticleReader
      article={article}
      sectionLabel="Tools & Thinking"
      backHref="/thinking-lab"
    />
  );
}
