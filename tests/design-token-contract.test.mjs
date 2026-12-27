import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readProjectFile(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

function readCssRule(source, selector) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = source.match(new RegExp(`(^|\\n)\\s*${escapedSelector}\\s*\\{[\\s\\S]*?\\n\\s*\\}`));
  assert.ok(match, `${selector} rule should exist`);
  return match[0];
}

function readLastCssRule(source, selector) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = [...source.matchAll(new RegExp(`(^|\\n)\\s*${escapedSelector}\\s*\\{[\\s\\S]*?\\n\\s*\\}`, "g"))];
  assert.ok(matches.length, `${selector} rule should exist`);
  return matches.at(-1)[0];
}

test("finance tool page wrappers use shared tokenized shell classes", async () => {
  const pageFiles = [
    "src/app/finance/margin-analysis/page.tsx",
  ];

  for (const path of pageFiles) {
    const source = await readProjectFile(path);
    assert.match(source, /finance-tool-page-shell/, `${path} should use the shared finance tool page shell`);
    assert.doesNotMatch(source, /bg-\[#faf9f5\]/, `${path} should not hardcode the page background`);
    assert.doesNotMatch(source, /text-\[#141413\]/, `${path} should not hardcode the foreground color`);
  }

  const globals = await readProjectFile("src/app/globals.css");
  const shellBlock = globals.match(/\.finance-tool-page-shell\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  const fallbackBlock = globals.match(/\.finance-tool-page-fallback\s*\{[\s\S]*?\n\}/)?.[0] ?? "";

  assert.match(shellBlock, /background:\s*var\(--background\)/);
  assert.match(shellBlock, /color:\s*var\(--foreground\)/);
  assert.match(fallbackBlock, /background:\s*var\(--background\)/);
  assert.match(fallbackBlock, /color:\s*var\(--foreground\)/);
});

test("global text selection colors use site tokens", async () => {
  const layout = await readProjectFile("src/app/layout.tsx");
  const globals = await readProjectFile("src/app/globals.css");

  assert.doesNotMatch(layout, /selection:[a-z-]+-\[#/);
  assert.doesNotMatch(layout, /selection:text-white/);

  const selectionBlocks = globals.match(/::selection\s*\{[\s\S]*?\n\}/g) ?? [];
  assert.ok(selectionBlocks.length > 0, "globals.css should define text selection styles");

  for (const selectionBlock of selectionBlocks) {
    assert.doesNotMatch(selectionBlock, /rgba\(/);
    assert.match(selectionBlock, /background:\s*var\(--accent\)/);
    assert.match(selectionBlock, /color:\s*var\(--card\)/);
  }
});

test("site navigation shadows use shared design tokens", async () => {
  const navigation = await readProjectFile("src/components/layout/SiteNavigation.tsx");
  const globals = await readProjectFile("src/app/globals.css");

  assert.doesNotMatch(navigation, /boxShadow:\s*"[^"]*rgba\(/);
  assert.match(navigation, /boxShadow:\s*"var\(--site-nav-button-shadow\)"/);
  assert.match(navigation, /boxShadow:\s*"var\(--site-nav-menu-shadow\)"/);
  assert.match(navigation, /boxShadow:\s*"var\(--site-nav-shell-shadow\)"/);

  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  assert.match(rootSource, /--site-nav-button-shadow:\s*0 8px 24px color-mix\(in srgb,\s*var\(--foreground\) 8%,\s*transparent\)/);
  assert.match(rootSource, /--site-nav-menu-shadow:\s*0 18px 44px color-mix\(in srgb,\s*var\(--foreground\) 12%,\s*transparent\)/);
  assert.match(rootSource, /--site-nav-shell-shadow:\s*0 12px 32px color-mix\(in srgb,\s*var\(--foreground\) 8%,\s*transparent\)/);
});

test("globals does not keep unused legacy glow or card base utilities", async () => {
  const globals = await readProjectFile("src/app/globals.css");

  assert.doesNotMatch(globals, /\.glow\s*\{/);
  assert.doesNotMatch(globals, /\.card-base\b/);
});

test("base shadow tokens derive from shared color tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");

  for (const tokenName of ["--shadow-sm", "--shadow-md", "--shadow-lg", "--shadow-glow"]) {
    const declaration = rootSource.match(new RegExp(`${tokenName}:[^;]+;`))?.[0] ?? "";
    assert.ok(declaration, `${tokenName} should be declared`);
    assert.doesNotMatch(declaration, /rgba\(/);
  }

  assert.match(rootSource, /--shadow-sm:\s*0 1px 2px 0 color-mix\(in srgb,\s*var\(--foreground\) 5%,\s*transparent\)/);
  assert.match(rootSource, /--shadow-md:\s*0 4px 6px -1px color-mix\(in srgb,\s*var\(--foreground\) 8%,\s*transparent\),\s*0 2px 4px -1px color-mix\(in srgb,\s*var\(--foreground\) 4%,\s*transparent\)/);
  assert.match(rootSource, /--shadow-lg:\s*0 10px 15px -3px color-mix\(in srgb,\s*var\(--foreground\) 8%,\s*transparent\),\s*0 4px 6px -2px color-mix\(in srgb,\s*var\(--foreground\) 4%,\s*transparent\)/);
  assert.match(rootSource, /--shadow-glow:\s*0 0 40px color-mix\(in srgb,\s*var\(--accent\) 10%,\s*transparent\)/);
});

test("finance model library hover card state derives from shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const hoverBlock = readLastCssRule(globals, ".finance-model-card:hover");

  for (const literal of [
    "border-color: color-mix(in srgb, var(--accent) 36%, var(--border))",
    "box-shadow: 0 18px 44px rgba(20, 20, 19, 0.08)",
  ]) {
    assert.doesNotMatch(hoverBlock, new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  assert.match(
    rootSource,
    /--finance-model-card-hover-border:\s*color-mix\(in srgb,\s*var\(--accent\) 36%,\s*var\(--border\)\)/
  );
  assert.match(
    rootSource,
    /--finance-model-card-hover-shadow:\s*0 18px 44px color-mix\(in srgb,\s*var\(--foreground\) 8%,\s*transparent\)/
  );
  assert.match(hoverBlock, /border-color:\s*var\(--finance-model-card-hover-border\)/);
  assert.match(hoverBlock, /box-shadow:\s*var\(--finance-model-card-hover-shadow\)/);
});

test("thinking lab card and panel shadows derive from shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const panelBlock = globals.match(/\.thinking-content-panel,\n\.thinking-tools-panel\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  const articleCardBlock = readCssRule(globals, ".thinking-article-card");
  const articleHoverBlock = readCssRule(globals, ".thinking-article-card:hover");
  const toolHoverBlock = readCssRule(globals, ".thinking-tool-card:hover");
  const scopedSource = [panelBlock, articleCardBlock, articleHoverBlock, toolHoverBlock].join("\n");

  assert.ok(panelBlock, "thinking lab panel rule should exist");
  for (const literal of [
    "0 18px 42px rgba(33, 29, 22, 0.055)",
    "0 10px 26px rgba(33, 29, 22, 0.04)",
    "0 14px 32px rgba(33, 29, 22, 0.06)",
    "0 12px 28px rgba(33, 29, 22, 0.055)",
  ]) {
    assert.doesNotMatch(scopedSource, new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  assert.match(rootSource, /--thinking-panel-shadow:\s*0 18px 42px color-mix\(in srgb,\s*var\(--foreground\) 5\.5%,\s*transparent\)/);
  assert.match(rootSource, /--thinking-article-card-shadow:\s*0 10px 26px color-mix\(in srgb,\s*var\(--foreground\) 4%,\s*transparent\)/);
  assert.match(rootSource, /--thinking-article-card-hover-shadow:\s*0 14px 32px color-mix\(in srgb,\s*var\(--foreground\) 6%,\s*transparent\)/);
  assert.match(rootSource, /--thinking-tool-card-hover-shadow:\s*0 12px 28px color-mix\(in srgb,\s*var\(--foreground\) 5\.5%,\s*transparent\)/);
  assert.match(panelBlock, /box-shadow:\s*var\(--thinking-panel-shadow\)/);
  assert.match(articleCardBlock, /box-shadow:\s*var\(--thinking-article-card-shadow\)/);
  assert.match(articleHoverBlock, /box-shadow:\s*var\(--thinking-article-card-hover-shadow\)/);
  assert.match(toolHoverBlock, /box-shadow:\s*var\(--thinking-tool-card-hover-shadow\)/);
});

test("thinking lab panel and card backgrounds derive from shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const panelBlock = globals.match(/\.thinking-content-panel,\n\.thinking-tools-panel\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  const articleCardBlock = readCssRule(globals, ".thinking-article-card");
  const toolCardBlock = readCssRule(globals, ".thinking-tool-card");
  const articleHoverBlock = readCssRule(globals, ".thinking-article-card:hover");
  const toolHoverBlock = readCssRule(globals, ".thinking-tool-card:hover");

  assert.ok(panelBlock, "thinking lab panel rule should exist");
  assert.match(rootSource, /--thinking-panel-bg:\s*color-mix\(in srgb,\s*var\(--card\) 90%,\s*transparent\)/);
  assert.match(rootSource, /--thinking-article-card-bg:\s*color-mix\(in srgb,\s*var\(--card\) 92%,\s*transparent\)/);
  assert.match(rootSource, /--thinking-tool-card-bg:\s*color-mix\(in srgb,\s*var\(--card\) 88%,\s*transparent\)/);
  assert.match(rootSource, /--thinking-card-hover-bg:\s*color-mix\(in srgb,\s*var\(--accent\) 7%,\s*var\(--card\)\)/);
  assert.match(panelBlock, /background:\s*var\(--thinking-panel-bg\)/);
  assert.match(articleCardBlock, /background:\s*var\(--thinking-article-card-bg\)/);
  assert.match(toolCardBlock, /background:\s*var\(--thinking-tool-card-bg\)/);
  assert.match(articleHoverBlock, /background:\s*var\(--thinking-card-hover-bg\)/);
  assert.match(toolHoverBlock, /background:\s*var\(--thinking-card-hover-bg\)/);
});

test("thinking lab filter chip backgrounds derive from shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const filterChipBlock = readCssRule(globals, ".thinking-filter-chip");
  const activeFilterChipBlock = readCssRule(globals, ".thinking-filter-chip.active");
  const filterChipCountBlock = readCssRule(globals, ".thinking-filter-chip span:last-child");

  assert.match(rootSource, /--thinking-filter-chip-bg:\s*color-mix\(in srgb,\s*var\(--card\) 88%,\s*var\(--background\)\)/);
  assert.match(rootSource, /--thinking-filter-chip-active-bg:\s*color-mix\(in srgb,\s*var\(--accent\) 9%,\s*var\(--card\)\)/);
  assert.match(rootSource, /--thinking-filter-chip-count-text:\s*color-mix\(in srgb,\s*var\(--muted\) 68%,\s*var\(--card\)\)/);
  assert.match(filterChipBlock, /background:\s*var\(--thinking-filter-chip-bg\)/);
  assert.match(activeFilterChipBlock, /background:\s*var\(--thinking-filter-chip-active-bg\)/);
  assert.match(filterChipCountBlock, /color:\s*var\(--thinking-filter-chip-count-text\)/);
});

test("thinking lab panels chips and cards derive border colors from shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const panelBlock = globals.match(/\.thinking-content-panel,\n\.thinking-tools-panel\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
  const filterChipBlock = readCssRule(globals, ".thinking-filter-chip");
  const activeFilterChipBlock = readCssRule(globals, ".thinking-filter-chip.active");
  const articleCardBlock = readCssRule(globals, ".thinking-article-card");
  const toolCardBlock = readCssRule(globals, ".thinking-tool-card");
  const articleHoverBlock = readCssRule(globals, ".thinking-article-card:hover");
  const toolHoverBlock = readCssRule(globals, ".thinking-tool-card:hover");

  assert.ok(panelBlock, "thinking lab panel rule should exist");
  assert.match(rootSource, /--thinking-panel-border:\s*color-mix\(in srgb,\s*var\(--foreground\) 9%,\s*var\(--border\)\)/);
  assert.match(rootSource, /--thinking-filter-chip-border:\s*color-mix\(in srgb,\s*var\(--foreground\) 8%,\s*var\(--border\)\)/);
  assert.match(rootSource, /--thinking-filter-chip-active-border:\s*color-mix\(in srgb,\s*var\(--accent\) 34%,\s*var\(--border\)\)/);
  assert.match(rootSource, /--thinking-article-card-border:\s*color-mix\(in srgb,\s*var\(--foreground\) 10%,\s*var\(--border\)\)/);
  assert.match(rootSource, /--thinking-tool-card-border:\s*color-mix\(in srgb,\s*var\(--foreground\) 9%,\s*var\(--border\)\)/);
  assert.match(rootSource, /--thinking-article-card-hover-border:\s*color-mix\(in srgb,\s*var\(--accent\) 28%,\s*var\(--border\)\)/);
  assert.match(rootSource, /--thinking-tool-card-hover-border:\s*color-mix\(in srgb,\s*var\(--accent\) 30%,\s*var\(--border\)\)/);
  assert.match(panelBlock, /border:\s*1px solid var\(--thinking-panel-border\)/);
  assert.match(filterChipBlock, /border:\s*1px solid var\(--thinking-filter-chip-border\)/);
  assert.match(activeFilterChipBlock, /border-color:\s*var\(--thinking-filter-chip-active-border\)/);
  assert.match(articleCardBlock, /border:\s*1px solid var\(--thinking-article-card-border\)/);
  assert.match(toolCardBlock, /border:\s*1px solid var\(--thinking-tool-card-border\)/);
  assert.match(articleHoverBlock, /border-color:\s*var\(--thinking-article-card-hover-border\)/);
  assert.match(toolHoverBlock, /border-color:\s*var\(--thinking-tool-card-hover-border\)/);
});

test("thinking lab index copy derives text colors from shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const eyebrowBlock = readCssRule(globals, ".thinking-index-eyebrow");
  const titleBlock = readCssRule(globals, ".thinking-index-title");
  const introBlock = readCssRule(globals, ".thinking-index-intro");
  const panelHeadingBlock = readCssRule(globals, ".thinking-panel-head h2");
  const filterChipBlock = readCssRule(globals, ".thinking-filter-chip");
  const activeFilterChipBlock = readCssRule(globals, ".thinking-filter-chip.active");
  const articleTitleBlock = readCssRule(globals, ".thinking-article-title");
  const articleDescBlock = readCssRule(globals, ".thinking-article-desc");
  const toolNameBlock = readCssRule(globals, ".thinking-tool-name");
  const toolDescBlock = readCssRule(globals, ".thinking-tool-desc");

  assert.match(rootSource, /--thinking-eyebrow-text:\s*var\(--accent\)/);
  assert.match(rootSource, /--thinking-title-text:\s*var\(--foreground\)/);
  assert.match(rootSource, /--thinking-intro-text:\s*color-mix\(in srgb,\s*var\(--foreground\) 56%,\s*var\(--muted\)\)/);
  assert.match(rootSource, /--thinking-panel-heading-text:\s*var\(--foreground\)/);
  assert.match(rootSource, /--thinking-filter-chip-text:\s*color-mix\(in srgb,\s*var\(--foreground\) 58%,\s*var\(--muted\)\)/);
  assert.match(rootSource, /--thinking-filter-chip-active-text:\s*color-mix\(in srgb,\s*var\(--foreground\) 86%,\s*var\(--accent\)\)/);
  assert.match(rootSource, /--thinking-article-title-text:\s*var\(--foreground\)/);
  assert.match(rootSource, /--thinking-article-desc-text:\s*color-mix\(in srgb,\s*var\(--foreground\) 52%,\s*var\(--muted\)\)/);
  assert.match(rootSource, /--thinking-tool-name-text:\s*var\(--foreground\)/);
  assert.match(rootSource, /--thinking-tool-desc-text:\s*color-mix\(in srgb,\s*var\(--foreground\) 52%,\s*var\(--muted\)\)/);
  assert.match(eyebrowBlock, /color:\s*var\(--thinking-eyebrow-text\)/);
  assert.match(titleBlock, /color:\s*var\(--thinking-title-text\)/);
  assert.match(introBlock, /color:\s*var\(--thinking-intro-text\)/);
  assert.match(panelHeadingBlock, /color:\s*var\(--thinking-panel-heading-text\)/);
  assert.match(filterChipBlock, /color:\s*var\(--thinking-filter-chip-text\)/);
  assert.match(activeFilterChipBlock, /color:\s*var\(--thinking-filter-chip-active-text\)/);
  assert.match(articleTitleBlock, /color:\s*var\(--thinking-article-title-text\)/);
  assert.match(articleDescBlock, /color:\s*var\(--thinking-article-desc-text\)/);
  assert.match(toolNameBlock, /color:\s*var\(--thinking-tool-name-text\)/);
  assert.match(toolDescBlock, /color:\s*var\(--thinking-tool-desc-text\)/);
});

test("thinking lab page background texture derives from shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const pageBlock = readCssRule(globals, ".thinking-index-page");

  for (const literal of [
    "repeating-linear-gradient(90deg, color-mix(in srgb, var(--foreground) 2%, transparent)",
    "repeating-linear-gradient(0deg, color-mix(in srgb, var(--foreground) 1.5%, transparent)",
    "linear-gradient(180deg, color-mix(in srgb, var(--card) 78%, var(--background)), var(--background) 52%)",
  ]) {
    assert.doesNotMatch(pageBlock, new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  assert.match(rootSource, /--thinking-page-grid-line-x:\s*color-mix\(in srgb,\s*var\(--foreground\) 2%,\s*transparent\)/);
  assert.match(rootSource, /--thinking-page-grid-line-y:\s*color-mix\(in srgb,\s*var\(--foreground\) 1\.5%,\s*transparent\)/);
  assert.match(rootSource, /--thinking-page-gradient-start:\s*color-mix\(in srgb,\s*var\(--card\) 78%,\s*var\(--background\)\)/);
  assert.match(rootSource, /--thinking-page-gradient-end:\s*var\(--background\)/);
  assert.match(pageBlock, /repeating-linear-gradient\(90deg,\s*var\(--thinking-page-grid-line-x\) 0 1px,\s*transparent 1px 64px\)/);
  assert.match(pageBlock, /repeating-linear-gradient\(0deg,\s*var\(--thinking-page-grid-line-y\) 0 1px,\s*transparent 1px 64px\)/);
  assert.match(pageBlock, /linear-gradient\(180deg,\s*var\(--thinking-page-gradient-start\),\s*var\(--thinking-page-gradient-end\) 52%\)/);
});

test("thinking lab tool icons derive colors from shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const toolIconBlock = readCssRule(globals, ".thinking-tool-icon");
  const alternateToolIconBlock = readCssRule(globals, ".thinking-tool-list article:nth-child(2) .thinking-tool-icon");

  assert.match(rootSource, /--thinking-tool-icon-bg:\s*var\(--accent-secondary\)/);
  assert.match(rootSource, /--thinking-tool-icon-alt-bg:\s*var\(--accent-tertiary\)/);
  assert.match(rootSource, /--thinking-tool-icon-text:\s*var\(--card\)/);
  assert.match(toolIconBlock, /color:\s*var\(--thinking-tool-icon-text\)/);
  assert.match(toolIconBlock, /background:\s*var\(--thinking-tool-icon-bg\)/);
  assert.match(alternateToolIconBlock, /background:\s*var\(--thinking-tool-icon-alt-bg\)/);
});

test("thinking lab article labels and action links derive colors from shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const articleTypeBlock = readCssRule(globals, ".thinking-article-type");
  const actionBlock = globals.match(/\.thinking-tool-action,\n\.thinking-article-action\s*\{[\s\S]*?\n\}/)?.[0] ?? "";

  assert.ok(actionBlock, "thinking lab shared action rule should exist");
  assert.match(rootSource, /--thinking-article-type-border:\s*color-mix\(in srgb,\s*var\(--foreground\) 8%,\s*var\(--border\)\)/);
  assert.match(rootSource, /--thinking-article-type-text:\s*color-mix\(in srgb,\s*var\(--foreground\) 56%,\s*var\(--muted\)\)/);
  assert.match(rootSource, /--thinking-article-type-bg:\s*color-mix\(in srgb,\s*var\(--background\) 74%,\s*var\(--card\)\)/);
  assert.match(rootSource, /--thinking-action-text:\s*var\(--foreground\)/);
  assert.match(articleTypeBlock, /border:\s*1px solid var\(--thinking-article-type-border\)/);
  assert.match(articleTypeBlock, /color:\s*var\(--thinking-article-type-text\)/);
  assert.match(articleTypeBlock, /background:\s*var\(--thinking-article-type-bg\)/);
  assert.match(actionBlock, /color:\s*var\(--thinking-action-text\)/);
});

test("finance model testing ribbon visuals use shared design tokens", async () => {
  const globals = await readProjectFile("src/app/globals.css");
  const rootBlocks = globals.match(/:root\s*\{[\s\S]*?\n\}/g) ?? [];
  const rootSource = rootBlocks.join("\n");
  const ribbonBlock = globals.match(/\.finance-model-status-ribbon\s*\{[\s\S]*?\n\}/)?.[0] ?? "";

  for (const literal of [
    "#ffad57",
    "#f47b35",
    "#e85f24",
    "rgba(217, 119, 87, 0.22)",
    "#fff",
    "rgba(98, 48, 20, 0.18)",
  ]) {
    assert.doesNotMatch(ribbonBlock.toLowerCase(), new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  assert.match(rootSource, /--finance-ribbon-bg:\s*linear-gradient\(135deg,\s*color-mix\(in srgb,\s*var\(--accent\)/);
  assert.match(rootSource, /--finance-ribbon-text:\s*var\(--card\)/);
  assert.match(rootSource, /--finance-ribbon-shadow:\s*0 8px 18px color-mix\(in srgb,\s*var\(--accent\) 22%,\s*transparent\)/);
  assert.match(rootSource, /--finance-ribbon-text-shadow:\s*0 1px 2px color-mix\(in srgb,\s*var\(--foreground\) 18%,\s*transparent\)/);
  assert.match(ribbonBlock, /background:\s*var\(--finance-ribbon-bg\)/);
  assert.match(ribbonBlock, /box-shadow:\s*var\(--finance-ribbon-shadow\)/);
  assert.match(ribbonBlock, /color:\s*var\(--finance-ribbon-text\)/);
  assert.match(ribbonBlock, /text-shadow:\s*var\(--finance-ribbon-text-shadow\)/);
});
