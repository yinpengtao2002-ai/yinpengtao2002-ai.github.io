/**
 * 模型页面左侧的导航：在几个模型之间直接切换，不用先退出去。
 * 宽屏是一条固定的窄栏，窄屏是左下角的按钮。样式都在 Shadow DOM 里，不影响模型自己的页面。
 * 独立页面里的 <script src="/model-nav.js" defer> 由 scripts/add-model-nav.mjs 加；Next 页面用 ModelNav.tsx。
 */
(() => {
  if (customElements.get("model-nav")) return;

  // 和 src/lib/finance/model-registry.json 对应，tests/model-nav.test.mjs 会检查
  const MODELS = [
    { href: "/checkmi/", label: "BC 经济性", title: "BC 经济性分析", icon: '<rect x="3" y="11" width="18" height="6" rx="1.5" fill="#e2412d"/><path d="M7.5 11a4.5 4.5 0 0 1 9 0z" fill="#86ade2"/><circle cx="7.5" cy="18" r="2.6" fill="#1b1a17"/><circle cx="16.5" cy="18" r="2.6" fill="#1b1a17"/>' },
    { href: "/finance/margin-analysis/", label: "单车归因", title: "单车指标变动归因模型", icon: '<rect x="2.5" y="9" width="4.5" height="12" rx="1" fill="#1f3fae"/><rect x="8" y="6" width="3.6" height="5" rx="1" fill="#f2b62c"/><rect x="12.6" y="3" width="3.6" height="5" rx="1" fill="#23895a"/><rect x="17" y="4" width="4.5" height="17" rx="1" fill="#e2412d"/>' },
    { href: "/charts/", label: "图表制作", title: "图表制作工具", icon: '<rect x="3" y="13" width="4" height="8" rx="1" fill="#23895a"/><rect x="8" y="9" width="4" height="12" rx="1" fill="#8d2250"/><rect x="13" y="6" width="4" height="15" rx="1" fill="#1f3fae"/><rect x="18" y="3" width="4" height="18" rx="1" fill="#e2412d"/>' },
    { href: "/design/", label: "预算看板", title: "部门预算看板", icon: '<rect x="3" y="3" width="8" height="8" rx="1.5" fill="#23895a"/><rect x="13" y="3" width="8" height="8" rx="1.5" fill="#f2b62c"/><rect x="3" y="13" width="8" height="8" rx="1.5" fill="#f0a08f"/><rect x="13" y="13" width="8" height="8" rx="1.5" fill="#1f3fae"/>' },
  ];
  // 这两个模型上传的数据只在当前页面里，离开就没了
  const KEEPS_DATA_IN_PAGE = ["/checkmi/", "/finance/margin-analysis/"];
  const WIDE = "(min-width: 1024px)", RAIL = 72;

  const here = () => location.pathname.replace(/\/?$/, "/");
  const home = '<path d="M4 11.5 12 4l8 7.5V20h-5.5v-5h-5v5H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>';
  const mail = '<rect x="3" y="5.5" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m4 7.5 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>';
  const svg = (content) => `<svg viewBox="0 0 24 24" aria-hidden="true">${content}</svg>`;

  const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
nav, button { font: 500 12px/1.3 "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif; color: #1b1a17; }
a { color: inherit; text-decoration: none; }
svg { display: block; width: 24px; height: 24px; flex: none; }
nav { position: fixed; z-index: 45; background: #fbf8f0; }
a:focus-visible, button:focus-visible { outline: 2px solid #1f3fae; outline-offset: 2px; }
a[aria-current] { background: #ece3cf; font-weight: 600; }
a:not([aria-current]):hover { background: #f3ecdc; }
.toggle { display: none; }
@media ${WIDE} {
  nav { inset: 0 auto 0 0; width: ${RAIL}px; padding: 10px 6px; display: flex; flex-direction: column; gap: 6px; border-right: 1px solid #e4dcc9; overflow-y: auto; }
  a { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 9px 0 8px; border-radius: 9px; font-size: 11px; white-space: nowrap; }
  .home { margin-bottom: 8px; }
  .all { margin-top: auto; }
  .all svg { display: none; }
}
@media not all and ${WIDE} {
  .toggle { position: fixed; z-index: 45; left: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 6px; height: 44px; padding: 0 14px 0 11px; border: 1px solid #e4dcc9; border-radius: 22px; background: #fbf8f0; box-shadow: 0 4px 14px rgb(40 30 10 / 18%); font-size: 14px; cursor: pointer; }
  .toggle svg { width: 20px; height: 20px; }
  nav { display: none; left: 12px; bottom: calc(64px + env(safe-area-inset-bottom, 0px)); width: 232px; max-height: calc(100vh - 90px); overflow-y: auto; padding: 6px; border: 1px solid #e4dcc9; border-radius: 14px; box-shadow: 0 10px 34px rgb(40 30 10 / 24%); }
  nav.open { display: block; }
  a { display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 12px; border-radius: 9px; font-size: 15px; }
}
@media not all and ${WIDE} {
  :host([inline]) { display: block; position: relative; }
  :host([inline]) .toggle { position: static; height: 36px; padding: 0 10px 0 8px; border-radius: 8px; box-shadow: none; }
  :host([inline]) nav { position: absolute; top: 42px; bottom: auto; left: 0; }
}
@media print { nav, .toggle { display: none !important; } }`;

  class ModelNav extends HTMLElement {
    connectedCallback() {
      const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
      const item = ({ href, label, title, icon }, name) =>
        `<a class="${name}" href="${href}" title="${title}"${href === here() ? ' aria-current="page"' : ""}>${svg(icon)}<span>${label}</span></a>`;
      root.innerHTML = `<style>${CSS}</style>
<nav id="list" aria-label="切换模型">${item({ href: "/", label: "首页", title: "回到首页", icon: home }, "home")}${MODELS.map((model) => item(model, "model")).join("")}${item({ href: "/finance/", label: "全部模型", title: "全部模型", icon: "" }, "all")}${item({ href: "/#contact", label: "联系我", title: "邮箱和 LinkedIn", icon: mail }, "contact")}</nav>
<button class="toggle" type="button" aria-expanded="false" aria-controls="list">${svg(MODELS[3].icon)}换模型</button>`;
      const list = root.querySelector("nav"), toggle = root.querySelector("button");
      const setOpen = (open) => {
        list.classList.toggle("open", open);
        toggle.setAttribute("aria-expanded", String(open));
      };

      this.listeners = new AbortController();
      const { signal } = this.listeners;
      toggle.addEventListener("click", () => setOpen(!list.classList.contains("open")), { signal });
      document.addEventListener("pointerdown", (event) => { if (!event.composedPath().includes(this)) setOpen(false); }, { signal });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !list.classList.contains("open")) return;
        setOpen(false);
        toggle.focus();
      }, { signal });

      // 动过数据之后换模型就开新标签页，这一页的数据留着
      if (KEEPS_DATA_IN_PAGE.includes(here())) {
        const keep = () => {
          for (const link of root.querySelectorAll("a:not([aria-current])")) {
            link.target = "_blank";
            link.title = "在新标签页打开，这一页的数据会留着";
          }
        };
        const watch = (target) => {
          for (const type of ["change", "drop"]) target?.addEventListener(type, keep, { signal, capture: true });
        };
        watch(document);
        for (const frame of document.querySelectorAll("iframe")) {
          watch(frame.contentDocument);
          frame.addEventListener("load", () => watch(frame.contentDocument), { signal });
        }
      }

      // 给窄栏让出位置。固定铺满的页面自己用 --model-nav-width 往右让
      this.space = document.createElement("style");
      this.space.textContent = `@media ${WIDE} { :root { --model-nav-width: ${RAIL}px; padding-left: ${RAIL}px; } } @media print { :root { --model-nav-width: 0px; padding-left: 0; } }`;
      document.head.append(this.space);
      // 图表这类按窗口大小排版的，让它们按新宽度再排一次
      dispatchEvent(new Event("resize"));
    }

    disconnectedCallback() {
      this.listeners?.abort();
      this.space?.remove();
    }
  }
  customElements.define("model-nav", ModelNav);

  // 独立页面没有自己放 <model-nav>，由这里补上
  if (document.currentScript?.hasAttribute("data-auto")) {
    // 页面留了 data-switch-slot 的，按钮放进页头，不浮在内容上
    const add = () => {
      const nav = document.createElement("model-nav"), slot = document.querySelector("[data-switch-slot]");
      if (slot) nav.setAttribute("inline", "");
      (slot ?? document.body).append(nav);
    };
    if (document.body) add();
    else document.addEventListener("DOMContentLoaded", add);
  }
})();
