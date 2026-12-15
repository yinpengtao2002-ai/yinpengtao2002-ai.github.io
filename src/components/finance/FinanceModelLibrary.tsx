"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import FinanceModelPreview from "@/components/finance/FinanceModelPreview";
import { financeModels, type FinanceModelItem } from "@/lib/finance/modelRegistry";

function ModelCardLink({ model, children }: { model: FinanceModelItem; children: ReactNode }) {
  // Standalone pages are plain HTML files: a Next link would prefetch the whole document as route data.
  if (model.standalone) {
    return <a href={`${model.href}/`} className="finance-model-card-link">{children}</a>;
  }
  return <Link href={model.href} className="finance-model-card-link">{children}</Link>;
}

export default function FinanceModelLibrary({ compact = false }: { compact?: boolean }) {
  const gridClassName = [
    "finance-model-library-grid",
    compact ? "compact" : "",
  ].filter(Boolean).join(" ");

  return (
    <section className="finance-model-library">
      <div className={gridClassName} aria-label="财务模型库">
        {financeModels.map((model, index) => (
          <motion.article
            key={model.slug}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: index * 0.04 }}
          >
            <ModelCardLink model={model}>
              <div
                className={[
                  "finance-model-card",
                  model.status === "testing" ? "has-status" : "",
                ].filter(Boolean).join(" ")}
              >
                <div className="finance-model-preview-frame">
                  <FinanceModelPreview
                    src={model.previewImage}
                    alt={model.previewAlt}
                    compact={compact}
                    priority={index === 0}
                  />
                  {model.status === "testing" ? (
                    <span
                      className="finance-model-status-ribbon"
                      aria-label={`${model.title}正在测试中`}
                    >
                      测试中
                    </span>
                  ) : null}
                </div>
                <div className="finance-model-card-body">
                  <h3 className="finance-model-card-title">
                    {model.title}
                  </h3>
                  <p className="finance-model-card-summary">
                    {model.summary}
                  </p>
                  <span className="finance-model-card-action">
                    打开模型 <ArrowRight />
                  </span>
                </div>
              </div>
            </ModelCardLink>
          </motion.article>
        ))}
      </div>
    </section>
  );
}
