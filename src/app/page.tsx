import type { Metadata } from "next";
import CapabilityHero from "@/components/home/CapabilityHero";
import HomeContactSection from "@/components/home/HomeContactSection";
import HomeThinkingSection from "@/components/home/HomeThinkingSection";
import JsonLd from "@/components/seo/JsonLd";
import { homeJsonLd } from "@/lib/site/structuredData";
import "./home.css";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <>
      <JsonLd data={homeJsonLd()} />
      <CapabilityHero />
      <HomeThinkingSection />
      <HomeContactSection />
    </>
  );
}
