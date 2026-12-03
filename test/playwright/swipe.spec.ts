import { expect, test } from "@playwright/test";

async function drag(
  page: Parameters<typeof test>[0]["page"],
  selector: string,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`No bounding box for ${selector}`);

  await page.mouse.move(box.x + from.x, box.y + from.y);
  await page.mouse.down();
  await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 8 });
  await page.mouse.up();
}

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

test("horizontal and vertical dragging change slides", async ({ page }) => {
  await page.goto("/test/playwright/fixtures/swipe.html");

  await expect(page.locator(".horizontal.slider")).toHaveClass(
    /slick-initialized/,
  );
  await expect(page.locator(".vertical.slider")).toHaveClass(
    /slick-initialized/,
  );

  expect(await currentIndex(page, ".horizontal.slider")).toBe("0");
  await drag(
    page,
    ".horizontal.slider .slick-list",
    { x: 240, y: 60 },
    { x: 40, y: 60 },
  );
  await page.waitForFunction(() => {
    return (
      document
        .querySelector(".horizontal.slider .slick-current")
        ?.getAttribute("data-slick-index") === "1"
    );
  });
  expect(await currentIndex(page, ".horizontal.slider")).toBe("1");

  expect(await currentIndex(page, ".vertical.slider")).toBe("0");
  await drag(
    page,
    ".vertical.slider .slick-list",
    { x: 120, y: 110 },
    { x: 120, y: 20 },
  );
  await page.waitForFunction(() => {
    return (
      document
        .querySelector(".vertical.slider .slick-current")
        ?.getAttribute("data-slick-index") === "1"
    );
  });
  expect(await currentIndex(page, ".vertical.slider")).toBe("1");
});
