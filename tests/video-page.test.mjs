import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import config from "../next.config.ts";
import sitemap from "../src/app/sitemap.ts";

const file = (name) => new URL(`../public/vedio/${name}`, import.meta.url);

test("/vedio serves the video on its own page, reachable by link only", async () => {
  const rewrites = await config.rewrites();
  assert.ok(rewrites.some((rule) => rule.source === "/vedio/" && rule.destination === "/vedio/index.html"));
  const robots = (await config.headers()).find((rule) => rule.source === "/vedio/:path*");
  assert.match(robots.headers.find((header) => header.key === "X-Robots-Tag").value, /noindex/);
  assert.ok(!sitemap().some((entry) => entry.url.includes("/vedio")));

  const html = await readFile(file("index.html"), "utf8");
  for (const [, name] of html.matchAll(/(?:src|poster)="\/vedio\/([^"?]+)/g)) await access(file(name));
  assert.match(html, /<video[^>]* controls/);
});
