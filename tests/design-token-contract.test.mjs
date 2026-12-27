import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readProjectFile(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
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

test("globals does not keep unused legacy glow or card base utilities", async () => {
  const globals = await readProjectFile("src/app/globals.css");

  assert.doesNotMatch(globals, /\.glow\s*\{/);
  assert.doesNotMatch(globals, /\.card-base\b/);
});
