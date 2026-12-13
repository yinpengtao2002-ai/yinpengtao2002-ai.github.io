import { serializeJsonLd } from "@/lib/site/structuredData";

/** Renders schema.org structured data as a plain (non-executable) script tag. */
export default function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
