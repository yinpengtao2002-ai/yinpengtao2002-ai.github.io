import Link from "next/link";
import styles from "./SiteBar.module.css";

const LINKS = [
  { href: "/finance", label: "财务模型" },
  { href: "/thinking-lab", label: "工具与思考" },
  { href: "/#contact", label: "联系我" },
];

/** 首页以外的页面共用的导航，位置和字号都和首页那条一样，切换页面时它像没动过。 */
export default function SiteBar({ current, night }: { current?: string; night?: boolean }) {
  return (
    <header className={styles.bar} data-night={night || undefined}>
      <Link href="/">Lucas Yin</Link>
      <nav aria-label="网站导航">
        {LINKS.map(({ href, label }) => (
          <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
    </header>
  );
}
