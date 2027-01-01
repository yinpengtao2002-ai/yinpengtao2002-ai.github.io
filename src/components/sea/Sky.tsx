"use client";

import { useEffect, useSyncExternalStore, type ComponentProps } from "react";
import { flushSync } from "react-dom";
import { SKY_SCRIPT, skyAt, type SkyName } from "@/lib/site/skyHours";
import styles from "./Sky.module.css";

/** 手机浏览器顶栏的颜色，和天空最上面那一条一样（Sky.module.css 的 --top） */
const TOP: Record<SkyName, string> = { dawn: "#9db7d8", day: "#63b4ea", dusk: "#2b2152", night: "#081a4d" };

const now = () => skyAt(Date.now());

/** 页面开着的时候到了换天色的点，就淡过去。 */
const watchClock = (notify: () => void) => {
  let shown = now();
  const timer = setInterval(() => {
    if (now() === shown) return;
    shown = now();
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.startViewTransition(() => flushSync(notify));
    } else notify();
  }, 20_000);
  return () => clearInterval(timer);
};

/**
 * 一片海和它上面的天：清晨太阳刚露出水面，白天挂在高处，傍晚落到水边，夜里换成月亮，按北京时间走。
 * 文字和里面的东西用 --ink、--frame 这些颜色，跟着天色一起变。#sea-ripple 也给水里的倒影用。
 */
export default function Sky({ children, className, ...rest }: ComponentProps<"div">) {
  const sky = useSyncExternalStore(watchClock, now, () => "night" as const);

  useEffect(() => {
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", TOP[sky]);
  }, [sky]);

  return (
    <div {...rest} className={`${styles.scene} ${className}`} data-sky={sky} suppressHydrationWarning>
      {/* 只有直接打开时要它；站内跳转过来，上面已经知道几点了 */}
      <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SKY_SCRIPT }} />
      <div className={styles.sky} aria-hidden="true">
        <i className={styles.disc} />
        <i className={styles.sea} />
        <i className={styles.glint} />
        <i className={styles.glint} />
        <svg width="0" height="0">
          <filter id="sea-ripple" x="-4%" width="108%">
            <feTurbulence type="fractalNoise" baseFrequency=".004 .09" numOctaves="2" seed="4" />
            <feDisplacementMap in="SourceGraphic" scale="26" xChannelSelector="R" yChannelSelector="A" />
          </filter>
        </svg>
      </div>
      {children}
    </div>
  );
}
