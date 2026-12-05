import { expect, type Page, test } from "@playwright/test";

const chat = (page: Page) => page.getByRole("textbox", { name: "Ask for a change" });

async function build(page: Page, prompt: string) {
  await page.getByRole("textbox", { name: "Describe a tool" }).fill(prompt);
  await page.keyboard.press("Enter");
  await expect(chat(page)).toBeEnabled({ timeout: 10_000 });
}

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test("ask, build, use, refine, back", async ({ page }) => {
  await build(page, "Softmax temperature playground");
  await expect(page.getByRole("heading", { name: "Softmax temperature", level: 2 })).toBeVisible();

  const top = page.locator('[data-node="top"]');
  const before = await top.textContent();
  await page.getByRole("slider", { name: "Temperature" }).fill("3");
  await expect(top).not.toHaveText(before ?? "");

  await chat(page).fill("Add entropy");
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-node="entropy"]')).toBeVisible({ timeout: 10_000 });
  await expect(chat(page)).toBeEnabled();

  await page.getByRole("button", { name: "Tools" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Softmax temperature" })).toHaveCount(1);
});

test("building a tool that is already saved does not duplicate it", async ({ page }) => {
  await build(page, "softmax with temperature");
  await page.getByRole("button", { name: "Tools" }).click();
  await expect(page.getByRole("button", { name: "Softmax temperature" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Cosine LR schedule" })).toHaveCount(1);
});

test("no layout shift after the header line", async ({ page }) => {
  await page
    .getByRole("textbox", { name: "Describe a tool" })
    .fill("Cosine LR schedule with warmup");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Cosine LR schedule", level: 2 })).toBeVisible();
  await page.waitForTimeout(700);
  const card = page.locator("[data-tool]");
  const atHeader = await card.boundingBox();
  await page.evaluate(() => {
    const w = window as Window & { shift?: number };
    w.shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        w.shift = (w.shift ?? 0) + (entry as PerformanceEntry & { value: number }).value;
      }
    }).observe({ type: "layout-shift" });
  });
  await expect(chat(page)).toBeEnabled({ timeout: 10_000 });
  expect(await card.boundingBox()).toEqual(atHeader);
  expect(await page.evaluate(() => (window as Window & { shift?: number }).shift)).toBe(0);
});

test("open a saved tool and go back with Escape", async ({ page }) => {
  await page.getByRole("button", { name: "Cosine LR schedule" }).click();
  await expect(page.getByRole("heading", { name: "Cosine LR schedule", level: 2 })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("going back during a build cancels it", async ({ page }) => {
  await page.getByRole("textbox", { name: "Describe a tool" }).fill("Weight memory for a 7B model");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Tools" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Model weight memory" })).toHaveCount(0);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the whole flow still works", async ({ page }) => {
    await build(page, "Weight memory for a 7B model in int4");
    await page.getByRole("radio", { name: "int4" }).check({ force: true });
    await expect(page.locator('[data-node="memory"]')).toContainText("3.5");
  });
});

test("an off-topic question gets a line from Orbi, not a tool", async ({ page }) => {
  await page.getByRole("textbox", { name: "Describe a tool" }).fill("where is bathroom?");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("ML and numbers");
  await expect(page.getByRole("textbox", { name: "Describe a tool" })).toBeVisible();
  await expect(page.locator("[data-tool]")).toHaveCount(0);
});
