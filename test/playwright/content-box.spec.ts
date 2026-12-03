import { expect, test } from "@playwright/test";

/**
 * Regression test for content-box vs border-box dimension handling.
 *
 * jQuery `.width()`/`.height()` (used by original slick) always return the
 * content-box size. The native port derives this from getBoundingClientRect(),
 * which is always the border-box size, so padding + border must be subtracted
 * unconditionally. A previous version subtracted them only for
 * `box-sizing: border-box`, which over-reported content-box elements (the CSS
 * default) by padding + border — most visibly corrupting `slideWidth` in
 * centerMode, where the `.slick-list` receives horizontal `centerPadding`.
 *
 * Every other fixture applies `* { box-sizing: border-box }`, which masks the
 * defect. This fixture deliberately does not.
 */
test("centerMode slideWidth accounts for content-box list padding", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto("/test/playwright/fixtures/content-box.html");
  await expect(page.locator("#center")).toHaveClass(/slick-initialized/);

  const measured = await page.locator("#center").evaluate((slider) => {
    const list = slider.querySelector(".slick-list") as HTMLElement;
    const cs = getComputedStyle(list);
    const padX =
      parseFloat(cs.paddingLeft || "0") + parseFloat(cs.paddingRight || "0");
    // clientWidth = content + padding (excludes border); recover content box.
    const listContent = list.clientWidth - padX;
    const inst = (slider as unknown as { slick: { slideWidth: number } }).slick;
    const firstSlide = slider.querySelector(
      ".slick-track > .slick-slide",
    ) as HTMLElement;
    return {
      boxSizing: cs.boxSizing,
      padX,
      listContent,
      slideWidth: inst.slideWidth,
      renderedSlide: Math.round(firstSlide.getBoundingClientRect().width),
      slidesToShow: 3,
    };
  });

  // Precondition: the list really is content-box and really is padded.
  expect(measured.boxSizing).toBe("content-box");
  expect(measured.padX).toBeGreaterThan(0);

  // slideWidth must be derived from the *content* width of the list, not its
  // border-box width. Original slick computes ceil(contentWidth / slidesToShow).
  const expected = Math.ceil(measured.listContent / measured.slidesToShow);
  expect(Math.abs(measured.slideWidth - expected)).toBeLessThanOrEqual(1);

  // And the visible slides must fit inside the list content box (the bug made
  // them ~15% too wide, so slidesToShow slides overflowed the padded list).
  expect(measured.renderedSlide * measured.slidesToShow).toBeLessThanOrEqual(
    measured.listContent + measured.slidesToShow + 1,
  );
});
