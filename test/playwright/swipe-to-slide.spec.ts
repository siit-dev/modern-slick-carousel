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

test("swipeToSlide advances by the crossed slide count instead of slidesToScroll", async ({
  page,
}) => {
  await page.goto("/test/playwright/fixtures/swipe-to-slide.html");
  await expect(page.locator(".swipe-to-slide.slider")).toHaveClass(
    /slick-initialized/,
  );

  await drag(
    page,
    ".swipe-to-slide.slider .slick-list",
    { x: 280, y: 60 },
    { x: 20, y: 60 },
  );

  await page.waitForFunction(() => {
    return (
      document
        .querySelector(".swipe-to-slide.slider .slick-current")
        ?.getAttribute("data-slick-index") === "1"
    );
  });

  const currentIndex = await page
    .locator(".swipe-to-slide.slider")
    .evaluate((slider) => {
      return (
        slider
          .querySelector(".slick-current")
          ?.getAttribute("data-slick-index") ?? null
      );
    });

  expect(currentIndex).toBe("1");
});
