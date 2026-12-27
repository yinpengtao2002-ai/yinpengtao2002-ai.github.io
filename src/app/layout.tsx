import type { Metadata, Viewport } from "next";
import { MotionConfig } from "framer-motion";
import "./globals.css";
import ClientShell from "@/components/ClientShell";
import PageTransition from "@/components/layout/PageTransition";
import { SITE_DESCRIPTION, SITE_NAME_WITH_ZH, SITE_NAME_ZH, SITE_URL } from "@/lib/site/config";

const HOME_TITLE = `${SITE_NAME_WITH_ZH}｜财务模型与 AI 工具`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "Lucas Yin",
  title: {
    default: HOME_TITLE,
    template: "%s | Lucas Yin",
  },
  description: SITE_DESCRIPTION,
  keywords: ["Lucas Yin", SITE_NAME_ZH, "财务模型", "财务建模", "经营分析", "财务 BP", "预算分析", "AI 工具", "financial modeling", "AI"],
  authors: [{ name: "Lucas Yin" }],
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/site-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/site-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "Lucas Yin",
    statusBarStyle: "default",
  },
  openGraph: {
    title: HOME_TITLE,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: "Lucas Yin",
    locale: "zh_CN",
    type: "website",
    images: [
      {
        url: "/images/og/lucas-yin-financial-modeling-ai.png",
        width: 1200,
        height: 630,
        alt: "Lucas Yin — Financial Modeling & AI",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: HOME_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/images/og/lucas-yin-financial-modeling-ai.png"],
  },
  verification: {
    google: "_SRIbBn9vkLjTvw36xM7n5Fx4SXdSY2WsTy-LYUtKm4",
  },
  robots: {
    index: true,
    follow: true,
  },
};

/** 手机浏览器顶栏的颜色，各页可以自己换 */
export const viewport: Viewport = { themeColor: "#faf9f5" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <head>
        <meta name="baidu-site-verification" content="codeva-GJRFTAT57B" />
        <meta name="baidu-site-verification" content="codeva-9201I1Yt1V" />
      </head>
      <body
        className="antialiased gradient-bg overflow-x-hidden"
      >
        <MotionConfig reducedMotion="user">
          <ClientShell />
          <main id="main-content" style={{ width: "100%", minWidth: 0, display: "block" }}>
            <PageTransition>{children}</PageTransition>
          </main>
        </MotionConfig>
      </body>
    </html>
  );
}
