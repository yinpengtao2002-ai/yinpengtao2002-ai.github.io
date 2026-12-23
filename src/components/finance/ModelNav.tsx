"use client";

import Script from "next/script";
import { createElement } from "react";

/** Next 页面里的模型导航。本体是 public/model-nav.js，独立的静态模型页也用它。 */
export default function ModelNav() {
    return (
        <>
            <Script src="/model-nav.js" />
            {createElement("model-nav")}
        </>
    );
}
