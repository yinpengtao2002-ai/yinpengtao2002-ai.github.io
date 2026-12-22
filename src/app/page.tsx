import type { Metadata } from "next";
import HomeStage from "@/components/home/HomeStage";
import JsonLd from "@/components/seo/JsonLd";
import { financeModels } from "@/lib/finance/modelRegistry";
import { thinkingLabContent } from "@/lib/data/thinkingLabContent";
import { dateUpdateMeta, homeJsonLd } from "@/lib/site/structuredData";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  other: dateUpdateMeta(...[...financeModels, ...thinkingLabContent].map((item) => item.date)),
};

export default function Home() {
  return (
    <>
      <JsonLd data={homeJsonLd()} />
      <HomeStage />
    </>
  );
}
