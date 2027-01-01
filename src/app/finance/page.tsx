import type { Metadata, Viewport } from "next";
import JsonLd from "@/components/seo/JsonLd";
import Sea from "@/components/sea/Sea";
import { financeModels } from "@/lib/finance/modelRegistry";
import { collectionJsonLd, dateUpdateMeta } from "@/lib/site/structuredData";

const TITLE = "财务模型";
const DESCRIPTION = "Lucas Yin 自己搭建并持续打磨的财务模型和分析工具。";
const COUNT = "零一两三四五六七八九十"[financeModels.length] ?? financeModels.length;
const dateMeta = dateUpdateMeta(...financeModels.map((model) => model.date));

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/finance" },
  other: dateMeta,
};

export const viewport: Viewport = { themeColor: "#081a4d" };

export default function FinancePage() {
  return (
    <>
      <JsonLd data={collectionJsonLd({ title: TITLE, description: DESCRIPTION, href: "/finance", date: dateMeta.dateUpdate })} />
      <Sea
        path="/finance"
        title={TITLE}
        intro={`自己搭的${COUNT}个模型，大多打开就能直接试。`}
        groups={[{
          id: "models",
          items: financeModels.map(({ slug, title, href, standalone, previewImage, previewAlt, card }) => ({
            kind: "screen",
            id: slug,
            name: card.name ?? title,
            href,
            standalone,
            picture: previewImage,
            alt: previewAlt,
            line: card.line,
            action: "打开模型",
          })),
        }]}
      />
    </>
  );
}
