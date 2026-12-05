import { expect, test } from "@playwright/test";

test("Orbi listens, thinks while building, then says the tool is ready", async ({ page }) => {
  await page.goto("/");
  const orbi = page.locator("[data-mood]");
  await expect(orbi).toHaveAttribute("data-mood", "idle");

  await page.getByRole("textbox", { name: "Describe a tool" }).fill("Softmax temperature");
  await expect(orbi).toHaveAttribute("data-mood", "listening");

  await page.keyboard.press("Enter");
  await expect(orbi).toHaveAttribute("data-mood", "thinking");
  await expect(page.getByRole("status")).toHaveText("Here you go.", { timeout: 15_000 });
  await expect(orbi).toHaveAttribute("data-mood", /talking|happy/);
  await expect(page.getByRole("status")).toHaveCount(0, { timeout: 5_000 });
  await expect(orbi).toHaveAttribute("data-mood", "idle");
});
