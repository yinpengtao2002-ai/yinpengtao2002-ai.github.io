import type { Metadata } from "next";
import ThinkingLabIndex from "@/components/thinking/ThinkingLabIndex";
import { thinkingLabContent } from "@/lib/data/thinkingLabContent";

export const metadata: Metadata = {
  title: "工具与思考",
  description: "Lucas Yin 关于经营分析、工具实践、市场观察和个人复盘的思考样本。",
  alternates: { canonical: "/thinking-lab" },
};

type ThinkingLabProps = {
  searchParams: Promise<{ category?: string | string[] }>;
};

export default async function ThinkingLabPage({ searchParams }: ThinkingLabProps) {
  const { category } = await searchParams;
  const requestedCategory = Array.isArray(category) ? category[0] : category;
  return <ThinkingLabIndex articles={thinkingLabContent} requestedCategory={requestedCategory} />;
}
