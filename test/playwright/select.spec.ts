import { expect, test } from "@playwright/test";

async function currentIndex(
  page: Parameters<typeof test>[0]["page"],
  selector: string,
): Promise<string | null> {
  return page.locator(selector).evaluate((slider) => {
    return (
      slider
        .querySelector(".slick-current")
        ?.getAttribute("data-slick-index") ?? null
    );
  });
}

test("focusOnSelect handles nested click targets", async ({ page }) => {
  await page.goto("/test/playwright/fixtures/select.html");

  await expect(page.locator(".focus-select.slider")).toHaveClass(
    /slick-initialized/,
  );
  await expect(page.locator(".focus-select-all-visible.slider")).toHaveClass(
    /slick-initialized/,
  );

  expect(await currentIndex(page, ".focus-select.slider")).toBe("0");
  await page
    .locator(".focus-select.slider .slick-slide[data-slick-index='3'] .content")
    .click();
  await page.waitForFunction(() => {
    return (
      document
        .querySelector(".focus-select.slider .slick-current")
        ?.getAttribute("data-slick-index") === "3"
    );
  });
  expect(await currentIndex(page, ".focus-select.slider")).toBe("3");

  expect(await currentIndex(page, ".focus-select-all-visible.slider")).toBe(
    "0",
  );
  await page
    .locator(
      ".focus-select-all-visible.slider .slick-slide[data-slick-index='2'] .content",
    )
    .click();
  await page.waitForFunction(() => {
    return (
      document
        .querySelector(".focus-select-all-visible.slider .slick-current")
        ?.getAttribute("data-slick-index") === "2"
    );
  });
  expect(await currentIndex(page, ".focus-select-all-visible.slider")).toBe(
    "2",
  );
});
