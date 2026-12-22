import type { Metadata } from "next";
import FinanceModelLibrary from "@/components/finance/FinanceModelLibrary";
// Imported here, not in a finance layout: the full-screen finance tools must not load it.
import "./finance-library.css";

export const metadata: Metadata = {
  title: "财务模型",
  description: "Lucas Yin 自己搭建并持续打磨的财务模型和分析工具。",
  alternates: { canonical: "/finance" },
};

export default function FinancePage() {
  return (
    <div className="finance-index-page">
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
