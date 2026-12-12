"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import SiteNavigation from "@/components/layout/SiteNavigation";
import { getRouteChrome } from "@/lib/site/route-chrome";

const MouseTrail = dynamic(() => import("@/components/ui/MouseTrail"), { ssr: false });
const ChatWidget = dynamic(() => import("@/components/ChatWidget"), { ssr: false });

// Which global UI a route gets is decided by the route chrome registry, not here.
export default function ClientShell() {
    const chrome = getRouteChrome(usePathname());

    return (
        <>
            {chrome.decorations && <MouseTrail />}
            {/* Navigation stays mounted and hides itself, so it keeps its resolved viewport profile across routes. */}
            <SiteNavigation />
            {chrome.assistant && <ChatWidget />}
        </>
    );
}
