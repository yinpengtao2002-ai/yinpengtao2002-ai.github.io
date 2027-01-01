import type { Metadata, Viewport } from "next";
import Sky from "@/components/sea/Sky";
import styles from "./page.module.css";

const NOTICE = "暂不公开发布";

export const metadata: Metadata = {
  title: NOTICE,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#081a4d" };

/** BC 经济性分析：首页和模型库照常展示，点进来只有这一句（用户 2027-01-02 定的，别加导航、按钮或说明）。 */
export default function CheckmiPage() {
  return (
    <Sky className={styles.page}>
      <h1>{NOTICE}</h1>
    </Sky>
  );
}
