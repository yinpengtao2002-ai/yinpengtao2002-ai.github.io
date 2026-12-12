import CapabilityHero from "@/components/home/CapabilityHero";
import HomeContactSection from "@/components/home/HomeContactSection";
import HomeThinkingSection from "@/components/home/HomeThinkingSection";
import "./home.css";

export default function Home() {
  return (
    <>
      <CapabilityHero />
      <HomeThinkingSection />
      <HomeContactSection />
    </>
  );
}
