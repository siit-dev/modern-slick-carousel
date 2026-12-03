import { expect, test } from "@playwright/test";

test("responsive settings apply and reset on viewport resize", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/test/playwright/fixtures/responsive.html");
  const root = page.locator("#responsive-settings");
  const activeSlides = root.locator(".slick-active:not(.slick-cloned)");

  await expect(root).toHaveClass(/slick-initialized/);
  await expect(activeSlides).toHaveCount(3);

  await page.setViewportSize({ width: 500, height: 600 });
  await expect(activeSlides).toHaveCount(1);
  await expect(root.locator(".slick-list")).toHaveCount(1);

  await page.setViewportSize({ width: 800, height: 600 });
  await expect(activeSlides).toHaveCount(3);
  await expect(root).toHaveClass(/slick-initialized/);
});

test("responsive unslick destroys slider on viewport resize", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/test/playwright/fixtures/responsive.html");
  const root = page.locator("#responsive-unslick");
  await expect(root).toHaveClass(/slick-initialized/);
  await root.evaluate(root => {
    root.addEventListener("unslick", event => {
      const { detail } = event as CustomEvent<[unknown, number]>;
      root.setAttribute("data-unslick-breakpoint", String(detail[1]));
    }, { once: true });
  });

  await page.setViewportSize({ width: 500, height: 600 });
  await expect(root).toHaveAttribute("data-unslick-breakpoint", "600");
  await expect(root).not.toHaveClass(/slick-initialized/);
  await expect(root.locator(".slick-list")).toHaveCount(0);

  await page.setViewportSize({ width: 800, height: 600 });
  // The other carousel confirms the debounced resize has been processed.
  await expect(page.locator("#responsive-settings .slick-active:not(.slick-cloned)")).toHaveCount(3);
  await expect(root).not.toHaveClass(/slick-initialized/);
  await expect(root.locator(".slick-list")).toHaveCount(0);
});
