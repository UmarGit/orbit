import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

type Prompts = Record<string, { en: string[] }>;
type Run = {
  kind: string;
  status: string;
  layoutShift: number | null;
  ttftMs: number | null;
  ttfnMs: number | null;
  ttiMs: number | null;
  tokens: number;
  spec: { parseErrors: number; validationErrors: number } | null;
};

const prompts = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../shared/golden/prompts.json"), "utf8"),
) as Prompts;

const chat = (page: Page) => page.getByRole("textbox", { name: "Ask for a change" });
const composer = (page: Page) => page.getByRole("textbox", { name: "Describe a tool" });

async function exportRuns(page: Page): Promise<Run[]> {
  await page.keyboard.press("`");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await (await download).path();
  return (JSON.parse(readFileSync(file, "utf8")) as { runs: Run[] }).runs;
}

test.describe("streaming every golden tool", () => {
  test.describe.configure({ mode: "parallel" });

  for (const [tool, { en }] of Object.entries(prompts)) {
    test(`${tool}: no layout shift after the header line`, async ({ page }) => {
      await page.goto("/");
      await composer(page).fill(en[0] ?? tool);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 2 })).toBeVisible();
      await page.waitForTimeout(700);
      const card = page.locator("[data-tool]");
      const settled = await card.boundingBox();
      await expect(chat(page)).toBeEnabled({ timeout: 15_000 });
      expect(await card.boundingBox()).toEqual(settled);

      const [run] = await exportRuns(page);
      expect(run).toMatchObject({ kind: "build", status: "done", layoutShift: 0 });
      expect(run?.spec).toMatchObject({ parseErrors: 0, validationErrors: 0 });
      expect(run?.tokens).toBeGreaterThan(10);
      const { ttftMs, ttfnMs, ttiMs } = run ?? {};
      expect(ttftMs).toBeGreaterThan(0);
      expect(ttfnMs).toBeGreaterThan(ttftMs ?? 0);
      expect(ttiMs).toBeGreaterThanOrEqual(ttfnMs ?? 0);
    });
  }
});

test("a refinement is recorded as a patch run", async ({ page }) => {
  await page.goto("/");
  await composer(page).fill("Weight memory for a 7B model");
  await page.keyboard.press("Enter");
  await expect(chat(page)).toBeEnabled({ timeout: 15_000 });
  await chat(page).fill("Add fp8");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("radio", { name: "fp8" })).toBeAttached({ timeout: 10_000 });
  await expect(chat(page)).toBeEnabled();

  const runs = await exportRuns(page);
  expect(runs.map((run) => run.kind)).toEqual(["build", "patch"]);
  expect(runs[1]).toMatchObject({ status: "done" });
  expect(typeof runs[1]?.layoutShift).toBe("number");
  await expect(page.locator('[data-metric="Ops"]')).not.toHaveText("0");
});
