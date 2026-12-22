import type { Metadata } from "next";
import FinanceModelLibrary from "@/components/finance/FinanceModelLibrary";
import JsonLd from "@/components/seo/JsonLd";
import { financeModels } from "@/lib/finance/modelRegistry";
import { collectionJsonLd, dateUpdateMeta } from "@/lib/site/structuredData";

const TITLE = "财务模型";
const DESCRIPTION = "Lucas Yin 自己搭建并持续打磨的财务模型和分析工具。";
const dateMeta = dateUpdateMeta(...financeModels.map((model) => model.date));

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/finance" },
  other: dateMeta,
};

export default function FinancePage() {
  return (
    <div className="finance-index-page">
      <JsonLd data={collectionJsonLd({ title: TITLE, description: DESCRIPTION, href: "/finance", date: dateMeta.dateUpdate })} />
      <div className="home-shell finance-index-shell">
        <section className="finance-index-hero" aria-labelledby="finance-index-title">
          <p className="finance-index-eyebrow">
            FINANCE MODELS
          </p>
          <h1 id="finance-index-title" className="finance-index-title">
            财务模型
          </h1>
          <p className="finance-index-intro">
            这里收录的是我自己搭建并持续打磨的财务模型和分析工具，欢迎大家使用。
          </p>
        </section>
        <FinanceModelLibrary compact />
      </div>
    </div>
  );
}
