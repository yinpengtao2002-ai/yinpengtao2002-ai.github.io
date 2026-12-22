import type { Metadata } from "next";
import JsonLd from "@/components/seo/JsonLd";
import ThinkingLabIndex from "@/components/thinking/ThinkingLabIndex";
import { thinkingLabContent } from "@/lib/data/thinkingLabContent";
import { collectionJsonLd, dateUpdateMeta } from "@/lib/site/structuredData";

const TITLE = "工具与思考";
const DESCRIPTION = "Lucas Yin 关于经营分析、工具实践、市场观察和个人复盘的思考样本。";
const dateMeta = dateUpdateMeta(...thinkingLabContent.map((item) => item.date));

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/thinking-lab" },
  other: dateMeta,
};

type ThinkingLabProps = {
  searchParams: Promise<{ category?: string | string[] }>;
};

export default async function ThinkingLabPage({ searchParams }: ThinkingLabProps) {
  const { category } = await searchParams;
  const requestedCategory = Array.isArray(category) ? category[0] : category;
  return (
    <>
      <JsonLd data={collectionJsonLd({ title: TITLE, description: DESCRIPTION, href: "/thinking-lab", date: dateMeta.dateUpdate })} />
      <ThinkingLabIndex articles={thinkingLabContent} requestedCategory={requestedCategory} />
    </>
  );
}
