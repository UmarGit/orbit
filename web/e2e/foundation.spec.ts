import { expect, test } from "@playwright/test";

test("page is cross-origin isolated for SharedArrayBuffer and WASM threads", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);
  expect(await page.evaluate(() => typeof SharedArrayBuffer)).toBe("function");
});

test("home renders greeting, saved tools and the chat field", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good /);
  await expect(page.getByRole("textbox", { name: "Describe a tool" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Softmax temperature" })).toBeVisible();
});
