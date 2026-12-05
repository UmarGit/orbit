import { expect, type Page, test } from "@playwright/test";

const chat = (page: Page) => page.getByRole("textbox", { name: "Ask for a change" });
const undo = (page: Page) => page.getByRole("button", { name: "Undo" });
const fp8 = (page: Page) => page.getByRole("radio", { name: "fp8" });

async function openWeights(page: Page) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Describe a tool" }).fill("Weight memory for a 7B model");
  await page.keyboard.press("Enter");
  await expect(chat(page)).toBeEnabled({ timeout: 15_000 });
}

async function ask(page: Page, change: string) {
  await chat(page).fill(change);
  await page.keyboard.press("Enter");
}

let errors: string[] = [];

test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test("refine morphs the tool in place, and undo restores it", async ({ page }) => {
  await openWeights(page);
  await expect(undo(page)).toHaveCount(0);
  const card = page.locator("[data-tool]");
  const before = await card.boundingBox();

  await ask(page, "Add an fp8 option");
  await expect(fp8(page)).toBeAttached({ timeout: 10_000 });
  await expect(chat(page)).toBeEnabled();
  expect(await card.boundingBox()).toEqual(before);

  await fp8(page).check({ force: true });
  await expect(page.locator('[data-node="memory"]')).toContainText("7.0");

  await undo(page).click();
  await expect(fp8(page)).toHaveCount(0);
  await expect(undo(page)).toHaveCount(0);
  await expect(page.locator('[data-node="memory"]')).toContainText("14.0");
});

test("Cmd+Z undoes the last change", async ({ page }) => {
  await openWeights(page);
  await ask(page, "Add fp8");
  await expect(undo(page)).toBeVisible({ timeout: 10_000 });
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("ControlOrMeta+z");
  await expect(fp8(page)).toHaveCount(0);
});

test("going back during a change leaves the tool as it was", async ({ page }) => {
  await openWeights(page);
  await ask(page, "Add fp8");
  await expect(page.locator('[data-mood="thinking"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Model weight memory" }).click();
  await expect(page.getByRole("radio", { name: "bf16" })).toBeAttached();
  await expect(fp8(page)).toHaveCount(0);
  await expect(undo(page)).toHaveCount(0);
});

test("a change that does nothing says so", async ({ page }) => {
  await openWeights(page);
  await ask(page, "Add fp8");
  await expect(undo(page)).toBeVisible({ timeout: 10_000 });
  await ask(page, "Add fp8 again");
  await expect(page.locator("[data-buddy-line]")).toHaveText("Hmm, nothing to change.", {
    timeout: 10_000,
  });
  await undo(page).click();
  await expect(fp8(page)).toHaveCount(0);
});
