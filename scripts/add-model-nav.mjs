/**
 * 给独立的静态模型页加上左侧导航（public/model-nav.js）。这些页面会被整份替换，
 * 所以每次构建前都会跑一遍；已经有的不会重复加。
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const MODEL_NAV_PAGES = ["checkmi", "charts", "design"];
const TAG = '<script src="/model-nav.js" defer data-auto></script>\n';

/** 去掉导航，得到上游原本的页面，用来核对发布的文件。 */
export const withoutModelNav = (html) => html.replace(TAG, "");

export function withModelNav(html) {
  const page = withoutModelNav(html), at = page.indexOf("</head>");
  if (at < 0) throw new Error("页面里没有 </head>，加不了模型导航");
  return page.slice(0, at) + TAG + page.slice(at);
}

export async function addModelNav() {
  for (const name of MODEL_NAV_PAGES) {
    const file = new URL(`../public/${name}/index.html`, import.meta.url);
    const html = await readFile(file, "utf8"), next = withModelNav(html);
    if (next !== html) {
      await writeFile(file, next);
      console.log(`已给 /${name}/ 加上模型导航`);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await addModelNav();
