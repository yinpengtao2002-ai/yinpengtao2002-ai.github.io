"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { siteConfig } from "@/lib/config/site";
import { scrollToSection } from "@/lib/scroll";
import { SITE_NAME_WITH_ZH } from "@/lib/site/config";
import heroBall from "./stage/hero-ball.json";
import heroPreview from "./stage/hero-preview.json";
import media from "./stage/media-version.json";
import StageNotice, { type StageNoticeReason } from "./StageNotice";
import styles from "./HomeStage.module.css";

const StagePreload = dynamic(() => import("./stage/Loader.js"));

const LINKEDIN_URL = "https://www.linkedin.com/in/lucasyin2002/";

const NAV_ITEMS = [
  { label: "财务模型", id: "models" },
  { label: "AI 探索", id: "ai" },
  { label: "联系我", id: "contact" },
];

/** 收在最后一屏的入口。external 的是独立页面，要整页打开。 */
const MORE_LINKS: Array<{ label: string; href: string; external?: boolean; note?: string }> = [
  { label: "全部文章", href: "/thinking-lab" },
  { label: "全部模型", href: "/finance" },
  { label: "AI 单词卡", href: "/tools/study-cards" },
  { label: "字幕工作台", href: "/tools/subtitle-workbench", external: true, note: "需工作区密码" },
  { label: "部门预算看板", href: "/design/", external: true },
];

const POSTERS = "/images/home/stage";

/** 3D 出来之前（以及出不来时）的静态画面，就是 3D 的第一帧，构图和它完全一致。 */
function Poster({ name, eager }: { name: string; eager?: boolean }) {
  return (
    <picture
      className={`${styles.poster} ${eager ? styles.preview : ""}`}
      style={eager ? { "--wide": `url(${heroPreview.wide})`, "--tall": `url(${heroPreview.tall})` } as CSSProperties : undefined}
    >
      <source media="(max-width: 768px)" srcSet={`${POSTERS}/${name}-mobile.webp?v=${media.version}`} />
      <img src={`${POSTERS}/${name}.webp?v=${media.version}`} alt="" loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "low"} />
    </picture>
  );
}

/** 手机上 3D 下载完之前，小球先在静态画面上跳。路线和 3D 里完全一样，3D 出来后从同一个位置接着跳。 */
function HeroBall() {
  return (
    <>
      <style>{heroBall.keyframes}</style>
      <span className={styles.ball} style={{ backgroundImage: `url(${heroBall.image})`, height: heroBall.size, animationName: "hero-ball", animationDuration: heroBall.duration }} data-stage-ball aria-hidden="true" />
    </>
  );
}

/** 每屏的入口长一个样，颜色跟着那屏的墙和文字走。 */
function Arrow({ down }: { down?: boolean }) {
  return (
    <svg className={styles.arrow} viewBox="0 0 16 16" aria-hidden="true">
      <path d={down ? "M8 2.5v11M3.5 9 8 13.5 12.5 9" : "M2.5 8h11M9 3.5 13.5 8 9 12.5"} />
    </svg>
  );
}

/** 一屏一件作品。顺序和 stage/poses.js 里的摆法一一对应。 */
function Scene({ id, poster, title, children }: { id?: string; poster: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className={styles.scene}>
      <div className={styles.copy}>
        <Poster name={poster} />
        <h2>{title}</h2>
        {children}
      </div>
    </section>
  );
}

export default function HomeStage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<{ reason: StageNoticeReason; film: boolean }>();

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    let retry = 0;
    let retriesLeft = 2;
    let reason: StageNoticeReason = "slow";
    const stop = () => {
      dispose?.();
      dispose = undefined;
    };
    const showPosters = () => {
      stop();
      if (cancelled) return;
      root.dataset.stage = "failed";
      setNotice({ reason, film: false });
    };

    // 没有显卡加速时放录好的动画；连视频也放不了就留在静态画面。
    const startFilm = async () => {
      stop();
      const { canPlayFilm, mountHomeFilm } = await import("./stage/film.js");
      if (cancelled) return;
      if (!canPlayFilm()) return showPosters();
      dispose = mountHomeFilm(root, showPosters);
      setNotice({ reason, film: true });
    };
    // three.js 随 HTML 预加载（StagePreload），首屏文字出来之后才启动。
    const startScene = async () => {
      const { mountHomeStage } = await import("./stage/Loader.js");
      if (cancelled) return;
      dispose = mountHomeStage(root, (problem: unknown) => {
        stop();
        if (problem !== "slow" && retriesLeft-- > 0) retry = window.setTimeout(() => startScene().catch(startFilm), 1200);
        else startFilm().catch(showPosters);
      });
    };
    const start = async () => {
      const { hasGraphicsAcceleration } = await import("./stage/shared.js");
      if (cancelled) return;
      // ?stage=3d 或 ?stage=film 可以指定版本，测试和录制用
      const forced = new URLSearchParams(window.location.search).get("stage");
      if (forced === "3d" || (forced !== "film" && hasGraphicsAcceleration())) await startScene().catch(startFilm);
      else {
        reason = "off";
        await startFilm();
      }
    };
    start().catch(showPosters);

    return () => {
      cancelled = true;
      window.clearTimeout(retry);
      stop();
    };
  }, []);

  const jumpTo = (event: MouseEvent, id: string) => {
    event.preventDefault();
    scrollToSection(id);
  };

  return (
    <div ref={rootRef} className={styles.root}>
      <StagePreload />
      <div className={styles.canvas} data-stage-canvas aria-hidden="true" />
      <header className={styles.nav}>
        <a href="#home" onClick={(event) => jumpTo(event, "home")}>Lucas Yin</a>
        <nav aria-label="首页导航">
          {NAV_ITEMS.map((item) => (
            <a key={item.id} href={`#${item.id}`} onClick={(event) => jumpTo(event, item.id)}>{item.label}</a>
          ))}
        </nav>
        {notice && <StageNotice {...notice} />}
      </header>
      <div className={styles.tip} data-stage-tip aria-hidden="true" />

      <section id="home" className={styles.scene}>
        <div className={styles.copy}>
          <Poster name="hero" eager />
          <HeroBall />
          <h1><span className={styles.name}>Lucas Yin</span>财务 BP。<br />做财务模型，也做 AI 小工具。</h1>
          <a className={`${styles.button} ${styles.hint}`} href="#models" onClick={(event) => jumpTo(event, "models")}>
            <span>往下滑<span className={styles.hintMore}>，积木会动</span></span>
            <Arrow down />
          </a>
        </div>
      </section>
      <Scene id="models" poster="car" title="BC 经济性分析">
        <p>测算一款车全周期的收入、毛利和 EBIT，<br />对比不同的经营假设。<span className={styles.play}>点一下车会加速。</span></p>
        <a className={styles.button} href="/checkmi/">打开模型<Arrow /></a>
      </Scene>
      <Scene poster="bridge" title="单车归因">
        <p>对比两期数据，看单车指标的变化<br />来自销量结构，还是单车水平。</p>
        <Link className={styles.button} href="/finance/margin-analysis">打开模型<Arrow /></Link>
      </Scene>
      <Scene poster="charts" title="图表制作工具">
        <p>从 Excel 粘贴数据，选一种图表，导出图片。<br />一共 16 种<span className={styles.play}>，点积木可以换着看</span>。</p>
        <a className={styles.button} href="/charts/">打开工具<Arrow /></a>
      </Scene>
      <Scene id="ai" poster="goal" title="守门小游戏">
        <p>用 AI 做的 3D 网页游戏，完整版由你来守门。<br /><span className={styles.play} data-stage-goal aria-live="polite">这里可以先点球门，踢几脚。</span></p>
        <Link className={styles.button} href="/tools/goalkeeper-landscape" prefetch={false}>打开游戏<Arrow /></Link>
      </Scene>
      <Scene id="contact" poster="contact" title="联系我">
        <div className={styles.buttons}>
          <a className={styles.button} href={`mailto:${siteConfig.links?.email}`}>{siteConfig.links?.email}</a>
          <a className={styles.button} href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer">LinkedIn</a>
        </div>
      </Scene>
      <section id="more" className={styles.scene}>
        <div className={`${styles.copy} ${styles.more}`}>
          <Poster name="more" />
          <div>
            <h2>其他</h2>
            <small>© {SITE_NAME_WITH_ZH}</small>
          </div>
          <ul>
            {MORE_LINKS.map(({ label, href, external, note }) => (
              <li key={href}>
                {external ? <a href={href}>{label}</a> : <Link href={href}>{label}</Link>}
                {note && <small>{note}</small>}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
