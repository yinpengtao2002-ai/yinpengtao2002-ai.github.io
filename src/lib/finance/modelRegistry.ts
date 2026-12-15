// The import attribute lets `node --test` load the registry directly, as bundlers do.
import registry from "./model-registry.json" with { type: "json" };

export type FinanceModelAccent = "orange" | "blue" | "green";
export type FinanceModelStatus = "testing";

export interface FinanceModelGuide {
  purpose: string;
  scenarios: string[];
  steps: string[];
  sampleData: string;
  fields: Array<{
    name: string;
    description: string;
  }>;
  pitfalls: string[];
  faq: Array<{
    question: string;
    answer: string;
  }>;
}

export interface FinanceModelItem {
  slug: string;
  title: string;
  summary: string;
  href: string;
  /** Served as a static HTML document outside the Next router, so link to it with a full page load. */
  standalone?: boolean;
  /** Listed in the model library but kept out of the sitemap and llms.txt. */
  noindex?: boolean;
  date: string;
  accent: FinanceModelAccent;
  status?: FinanceModelStatus;
  previewImage: string;
  previewAlt: string;
  aiGuide: FinanceModelGuide;
}

export const financeModels = registry.models as FinanceModelItem[];

const noindexFinanceHrefs = new Set(financeModels.filter((model) => model.noindex).map((model) => model.href));

export function isIndexableFinanceHref(href: string) {
  return !noindexFinanceHrefs.has(href);
}

export function getFinanceModelBySlug(slug: string) {
  return financeModels.find((model) => model.slug === slug);
}
