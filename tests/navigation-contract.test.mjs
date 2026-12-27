import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const layout = await readFile(
  new URL("../src/app/layout.tsx", import.meta.url),
  "utf8"
);
const pageTransition = await readFile(
  new URL("../src/components/layout/PageTransition.tsx", import.meta.url),
  "utf8"
);
const clientShell = await readFile(
  new URL("../src/components/ClientShell.tsx", import.meta.url),
  "utf8"
);
const mouseTrail = await readFile(
  new URL("../src/components/ui/MouseTrail.tsx", import.meta.url),
  "utf8"
);
const globals = await readFile(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8"
);

test("pages outside the homepage share one plain navigation that needs no script", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const siteBar = await read("../src/components/layout/SiteBar.tsx");
  assert.doesNotMatch(siteBar, /"use client"/);
  for (const href of ["/finance", "/thinking-lab", "/#contact"]) assert.ok(siteBar.includes(`"${href}"`), href);
  for (const page of ["../src/components/night/Night.tsx", "../src/app/not-found.tsx"]) {
    assert.match(await read(page), /<SiteBar/, page);
  }
});

test("root layout wraps pages with a restrained route transition", () => {
  assert.match(layout, /import PageTransition from "@\/components\/layout\/PageTransition"/);
  assert.match(layout, /<PageTransition>\{children\}<\/PageTransition>/);
  assert.match(pageTransition, /usePathname/);
  assert.match(pageTransition, /getRouteChrome\(pathname\)\.transition/);
  assert.match(pageTransition, /prefersReducedMotion/);
  assert.match(pageTransition, /y:\s*12/);
  assert.doesNotMatch(pageTransition, /x:\s*["'{-]/);
});

test("root layout lets Framer Motion follow the user reduced-motion preference globally", () => {
  assert.match(layout, /import \{ MotionConfig \} from "framer-motion"/);
  assert.match(layout, /<MotionConfig\s+reducedMotion="user">[\s\S]*<PageTransition>\{children\}<\/PageTransition>[\s\S]*<\/MotionConfig>/);
});

test("site keeps a single light theme without a dark-mode toggle", () => {
  assert.doesNotMatch(clientShell, /ThemeToggle/);
  assert.doesNotMatch(clientShell, /theme/i);
  assert.doesNotMatch(globals, /\[data-theme="dark"\]/);
  assert.doesNotMatch(globals, /Dark Theme/);
});

test("decorative mouse trail respects reduced motion and avoids expensive blend mode", () => {
  assert.match(mouseTrail, /import \{ useReducedMotion \} from "framer-motion"/);
  assert.match(mouseTrail, /const prefersReducedMotion = useReducedMotion\(\)/);
  assert.match(mouseTrail, /const shouldDisableTrail = isTouchDevice \|\| prefersReducedMotion/);
  assert.match(mouseTrail, /if \(shouldDisableTrail\) return/);
  assert.match(mouseTrail, /if \(shouldDisableTrail\) return null/);
  assert.match(mouseTrail, /const PARTICLE_SPAWN_INTERVAL_MS = 32/);
  assert.match(mouseTrail, /let lastParticleEmitTime = 0/);
  assert.match(mouseTrail, /if \(eventTime - lastParticleEmitTime < PARTICLE_SPAWN_INTERVAL_MS\) return/);
  assert.match(mouseTrail, /if \(particles\.length >= maxParticles\) return/);
  assert.match(mouseTrail, /Math\.min\(PARTICLES_PER_EMIT, availableSlots\)/);
  assert.doesNotMatch(mouseTrail, /for \(let i = 0; i < 3; i\+\+\)/);
  assert.doesNotMatch(mouseTrail, /mix-blend-multiply/);
});

