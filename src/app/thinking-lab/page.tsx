import type { Metadata } from "next";
import { Suspense } from "react";
import ThinkingLabCategoryPrepaint from "@/components/thinking/ThinkingLabCategoryPrepaint";
import ThinkingLabIndex from "@/components/thinking/ThinkingLabIndex";
import ThinkingLabIndexFromSearchParams from "@/components/thinking/ThinkingLabIndexFromSearchParams";
import { thinkingLabContent } from "@/lib/data/thinkingLabContent";
import { toThinkingLabEntry } from "@/lib/data/thinkingLabView";
// Imported here, not in a thinking-lab layout: article pages must not load it.
import "./thinking-lab.css";

export const metadata: Metadata = {
  title: "工具与思考",
  description: "Lucas Yin 关于经营分析、工具实践、市场观察和个人复盘的思考样本。",
  alternates: { canonical: "/thinking-lab" },
};

const entries = thinkingLabContent.map(toThinkingLabEntry);

// Static page: the category filter is read in the browser. The fallback is the
// prerendered HTML (all categories, adjusted before paint by the prepaint script).
export default function ThinkingLabPage() {
  return (
    <Suspense
      fallback={(
        <>
          <ThinkingLabIndex entries={entries} />
          <ThinkingLabCategoryPrepaint />
        </>
      )}
    >
      <ThinkingLabIndexFromSearchParams entries={entries} />
    </Suspense>
  );
}
