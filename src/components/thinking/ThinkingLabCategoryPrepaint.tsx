import { THINKING_ALL_CATEGORY, THINKING_TOOLS_CATEGORY } from "@/lib/data/thinkingLabView";

/**
 * The static /thinking-lab HTML lists every category. When the page is opened
 * directly at `?category=…`, this inline script (placed right after that HTML
 * inside the Suspense fallback) applies the same filter before first paint, so
 * the client render that replaces the fallback does not move anything. React
 * discards the fallback without hydrating it, so editing its DOM is safe.
 */
const script = `(function () {
  var category = new URLSearchParams(window.location.search).get("category");
  var script = document.currentScript;
  var page = script && script.previousElementSibling;
  if (!category || !page) return;
  var grid = page.querySelector(".thinking-main-grid");
  if (category === ${JSON.stringify(THINKING_TOOLS_CATEGORY)}) {
    var tools = page.querySelector(".thinking-tools-panel");
    if (grid && tools) grid.insertBefore(tools, grid.firstChild);
    return;
  }
  if (category === ${JSON.stringify(THINKING_ALL_CATEGORY)}) return;
  var chips = page.querySelectorAll(".thinking-filter-chip");
  var match = null;
  for (var i = 0; i < chips.length; i++) if (chips[i].getAttribute("data-thinking-category") === category) match = chips[i];
  if (!match) return;
  for (var j = 0; j < chips.length; j++) {
    chips[j].classList.toggle("active", chips[j] === match);
    if (chips[j] === match) chips[j].setAttribute("aria-current", "page");
    else chips[j].removeAttribute("aria-current");
  }
  var articles = page.querySelectorAll(".thinking-article-list > article");
  for (var k = 0; k < articles.length; k++) {
    if (articles[k].getAttribute("data-thinking-category") !== category) articles[k].remove();
  }
})();`;

export default function ThinkingLabCategoryPrepaint() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
