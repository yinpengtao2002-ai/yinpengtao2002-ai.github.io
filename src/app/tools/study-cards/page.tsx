import type { Metadata } from "next";
import JsonLd from "@/components/seo/JsonLd";
import { studyCardsContent } from "@/lib/data/thinkingLabContent";
import { dateUpdateMeta, webApplicationJsonLd } from "@/lib/site/structuredData";
import StudyCardsTool from "./StudyCardsTool";

export const metadata: Metadata = {
  title: "AI 单词卡",
  description: "从英文文章或单词清单生成背诵卡，逐张记中文释义和例句。",
  alternates: { canonical: "/tools/study-cards" },
  other: dateUpdateMeta(studyCardsContent.date),
};

export default function StudyCardsPage() {
  return (
    <>
      <JsonLd data={webApplicationJsonLd(studyCardsContent, "EducationalApplication")} />
      <StudyCardsTool />
    </>
  );
}
