import type { Metadata } from "next";
import HomeStage from "@/components/home/HomeStage";
import JsonLd from "@/components/seo/JsonLd";
import { homeJsonLd } from "@/lib/site/structuredData";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <>
      <JsonLd data={homeJsonLd()} />
      <HomeStage />
    </>
  );
}
