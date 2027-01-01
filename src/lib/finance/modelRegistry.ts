// The import attribute lets `node --test` load the registry directly, as bundlers do.
import registry from "./model-registry.json" with { type: "json" };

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
  /** Its entry in the model library: one line of copy, and a shorter name when the title is long. */
  card: { line: string; name?: string };
  previewImage: string;
  previewAlt: string;
  /** Missing for a model that is shown but not open to the public. */
  aiGuide?: FinanceModelGuide;
}

export const financeModels = registry.models as FinanceModelItem[];

const noindexFinanceHrefs = new Set(financeModels.filter((model) => model.noindex).map((model) => model.href));

export function isIndexableFinanceHref(href: string) {
  return !noindexFinanceHrefs.has(href);
}
