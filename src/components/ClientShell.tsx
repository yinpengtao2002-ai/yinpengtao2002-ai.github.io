"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { getRouteChrome } from "@/lib/site/route-chrome";

const MouseTrail = dynamic(() => import("@/components/ui/MouseTrail"), { ssr: false });

// Which global UI a route gets is decided by the route chrome registry, not here.
export default function ClientShell() {
    return getRouteChrome(usePathname()).decorations ? <MouseTrail /> : null;
}
