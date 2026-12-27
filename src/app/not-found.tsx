import Link from "next/link";
import SiteBar from "@/components/layout/SiteBar";
import NightSky from "@/components/night/NightSky";
import styles from "./not-found.module.css";

/** 和两张目录页同一片海，只是什么都没亮。 */
export default function NotFound() {
  return (
    <div className={styles.page}>
      <NightSky />
      <SiteBar night />
      <h1>这一页找不到了</h1>
      <p>链接可能改过，或者地址输错了。</p>
      <Link href="/">
        回到首页
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8h11M9 3.5 13.5 8 9 12.5" /></svg>
      </Link>
    </div>
  );
}
