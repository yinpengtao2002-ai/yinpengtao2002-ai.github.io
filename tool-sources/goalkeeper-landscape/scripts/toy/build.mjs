// node scripts/toy/build.mjs [detail] → public/assets/athletes/figure.mesh
// Sculpts all parts side by side and packs them into one file:
//   u32 length + JSON { parts: { name: { at, bytes } } } + the parts, 4-byte aligned.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HAIR_STYLES } from "../../src/three/toy-body.js";

const here = dirname(fileURLToPath(import.meta.url));
const names = ["player", "keeper", ...HAIR_STYLES.map((h) => `hair:${h}`)];
const work = mkdtempSync(join(tmpdir(), "figure-"));
const file = (name) => join(work, name.replace(":", "-"));
const queue = [...names];
const sculpt = async () => {
  while (queue.length) {
    const name = queue.shift();
    await new Promise((done, fail) => spawn(process.execPath, [join(here, "sculpt.mjs"), name, file(name), process.argv[2] || "1"], { stdio: "inherit" }).on("exit", (code) => (code ? fail(new Error(`${name} failed`)) : done())));
  }
};
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 2)) }, sculpt));
const parts = {}, chunks = [];
let at = 0;
for (const name of names) {
  const bytes = readFileSync(file(name));
  parts[name] = { at, bytes: bytes.length };
  chunks.push(bytes);
  at += bytes.length;
}
let head = Buffer.from(JSON.stringify({ parts }));
head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, " ")]);
const size = Buffer.alloc(4);
size.writeUInt32LE(head.length);
const out = join(here, "../../public/assets/athletes/figure.mesh");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([size, head, ...chunks]));
rmSync(work, { recursive: true });
console.log(`figure.mesh ${((at + head.length) / 1024).toFixed(0)} KB`);
