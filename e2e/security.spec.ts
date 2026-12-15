import { expect, test } from "@playwright/test";

test("production pages send the hardened content security policy", async ({ page }) => {
  const response = await page.goto("/");
  const policy = response?.headers()["content-security-policy"] ?? "";

  expect(policy).toContain("script-src-attr 'none'");
  expect(policy).toContain("connect-src 'self'");
  expect(policy).not.toContain("'unsafe-eval'");
});

test("goalkeeper direct entry mounts its WebAssembly runtime under the CSP", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  const response = await page.goto("/tools/goalkeeper-landscape/");
  const policy = response?.headers()["content-security-policy"] ?? "";

  expect(policy).toContain("'wasm-unsafe-eval'");
  expect(policy).not.toContain("'unsafe-eval'");
  await expect.poll(
    () => page.evaluate(() => Boolean(Reflect.get(window, "goalkeeperRuntime"))),
  ).toBe(true);
  expect(await page.locator("canvas").count()).toBeGreaterThan(0);
  expect(consoleErrors).toEqual([]);
});
