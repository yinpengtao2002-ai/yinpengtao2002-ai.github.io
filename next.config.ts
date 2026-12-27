import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = dirname(fileURLToPath(import.meta.url));
const shouldUpgradeInsecureRequests = process.env.NODE_ENV === "production";
const upgradeInsecureRequestsDirective = shouldUpgradeInsecureRequests ? ["upgrade-insecure-requests"] : [];

const baseContentSecurityPolicyDirectives = [
  "default-src 'self'",
  // CSP belongs to the document, so client navigation into WASM tools must
  // also work from the homepage/catalog. This does not permit JavaScript eval.
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' https: blob: data:",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

const contentSecurityPolicy = [
  ...baseContentSecurityPolicyDirectives,
  "frame-ancestors 'none'",
  ...upgradeInsecureRequestsDirective,
].join("; ");

const sameOriginFrameContentSecurityPolicy = [
  ...baseContentSecurityPolicyDirectives,
  "frame-ancestors 'self'",
  ...upgradeInsecureRequestsDirective,
].join("; ");

const goalkeeperContentSecurityPolicy = [
  ...baseContentSecurityPolicyDirectives.map((directive) =>
    directive.startsWith("script-src ")
      ? "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:"
      : directive,
  ),
  "frame-ancestors 'none'",
  ...upgradeInsecureRequestsDirective,
].join("; ");

const sharedSecurityHeaders = [
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
];

const denyFramingHeaders = [
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy,
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  ...sharedSecurityHeaders,
];

const sameOriginFrameHeaders = [
  {
    key: "Content-Security-Policy",
    value: sameOriginFrameContentSecurityPolicy,
  },
  {
    key: "X-Frame-Options",
    value: "SAMEORIGIN",
  },
  ...sharedSecurityHeaders,
];

const goalkeeperHeaders = [
  {
    key: "Content-Security-Policy",
    value: goalkeeperContentSecurityPolicy,
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  ...sharedSecurityHeaders,
];

// The standalone BC dashboard can read user-selected HTTPS JSON data sources.
// Keep this capability scoped to /checkmi; the rest of the site stays same-origin.
const checkmiHeaders = [
  ...denyFramingHeaders.filter((header) => header.key !== "Content-Security-Policy"),
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy.replace("connect-src 'self'", "connect-src 'self' https:"),
  },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
];

// 已下线的财务模型，旧链接永久跳转到模型库，让搜索引擎尽快换掉旧网址
const RETIRED_FINANCE_PATHS = [
  "/finance/perspective-bi",
  "/finance/business-analysis",
  "/finance/monthly-trend",
  "/finance/profit-structure",
  "/finance/sensitivity-analysis",
  "/finance/finance-ai-assistant",
  "/finance/finance-ai-assistant/demo",
  "/tools/finance-ai-assistant",
];

const nextConfig: NextConfig = {
  // Pin the workspace root so Turbopack does not infer the parent home folder.
  turbopack: {
    root: projectRoot,
  },

  // Disable image optimization for compatibility
  images: {
    unoptimized: true,
  },

  // Trailing slash for compatibility
  trailingSlash: true,

  async headers() {
    return [
      {
        source: "/",
        headers: denyFramingHeaders,
      },
      {
        source: "/:path*",
        headers: denyFramingHeaders,
      },
      {
        // 地址后面带版本号（stage/media-version.json），重录后浏览器会直接取新的
        source: "/:kind(images|videos)/home/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        source: "/tools/goalkeeper-landscape/:path*",
        headers: goalkeeperHeaders,
      },
      {
        source: "/tools/margin-analysis/:path*",
        headers: sameOriginFrameHeaders,
      },
      {
        source: "/checkmi/:path*",
        headers: checkmiHeaders,
      },
      {
        // 操作视频只凭链接访问，不进导航、站点地图和搜索引擎
        source: "/vedio/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
      },
    ];
  },

  async rewrites() {
    return [
      { source: "/checkmi/", destination: "/checkmi/index.html" },
      { source: "/design/", destination: "/design/index.html" },
      { source: "/charts/", destination: "/charts/index.html" },
      { source: "/vedio/", destination: "/vedio/index.html" },
    ];
  },

  async redirects() {
    return [
      {
        source: "/ai",
        destination: "/thinking-lab",
        permanent: true,
      },
      {
        source: "/essays",
        destination: "/thinking-lab",
        permanent: true,
      },
      {
        source: "/article/ai/:slug",
        destination: "/thinking-lab/:slug",
        permanent: true,
      },
      {
        source: "/article/essays/:slug",
        destination: "/thinking-lab/:slug",
        permanent: true,
      },
      ...RETIRED_FINANCE_PATHS.map((source) => ({ source, destination: "/finance/", permanent: true })),
      { source: "/tools/study-cards", destination: "/thinking-lab/", permanent: true },
      { source: "/video", destination: "/vedio/", permanent: false },
      {
        source: "/tools/goalkeeper-landscape-lab",
        destination: "/tools/goalkeeper-landscape",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
