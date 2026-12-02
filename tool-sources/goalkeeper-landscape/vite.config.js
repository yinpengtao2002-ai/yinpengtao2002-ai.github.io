import { defineConfig } from "vite";

export default defineConfig({
  base: "/tools/goalkeeper-landscape/",
  build: { manifest: "runtime-assets.json" },
});
