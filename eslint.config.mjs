import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["scripts/**/*.js", "tool-sources/budget-dashboard/tests/**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    ".vercel/**",
    ".worktrees/**",
    "social-card-prompt-handoff*/**",
    "next-env.d.ts",
    "public/vendor/**",
    "public/checkmi/assets/**",
    "public/tools/goalkeeper-landscape/assets/**",
    "tool-sources/goalkeeper-landscape/dist/**",
    "tool-sources/budget-dashboard/src/vendor/**",
  ]),
]);

export default eslintConfig;
