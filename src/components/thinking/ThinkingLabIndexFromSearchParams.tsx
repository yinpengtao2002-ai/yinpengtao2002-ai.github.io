"use client";

import { useSearchParams } from "next/navigation";
import ThinkingLabIndex from "./ThinkingLabIndex";
import type { ThinkingLabEntry } from "@/lib/data/thinkingLabView";

/** Reads `?category=` in the browser so /thinking-lab can stay a static page. */
export default function ThinkingLabIndexFromSearchParams({ entries }: { entries: ThinkingLabEntry[] }) {
  const searchParams = useSearchParams();
  return <ThinkingLabIndex entries={entries} requestedCategory={searchParams.get("category")} />;
}
