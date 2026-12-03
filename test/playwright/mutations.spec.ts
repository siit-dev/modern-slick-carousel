import { expect, test } from "@playwright/test";

type MutationState = {
  totalSlides: number;
  dataIndexes: string[];
  labels: string[];
};

async function readState(
  page: Parameters<typeof test>[0]["page"],
): Promise<MutationState> {
  return page.locator(".mutations.slider").evaluate((slider) => {
    const slides = Array.from(
      slider.querySelectorAll<HTMLElement>(".slick-slide:not(.slick-cloned)"),
    );

    return {
      totalSlides: slides.length,
      dataIndexes: slides.map(
        (slide) => slide.getAttribute("data-slick-index") ?? "",
      ),
      labels: slides.map((slide) => slide.textContent?.trim() ?? ""),
    };
  });
}

test("add/remove/filter/unfilter keep slide ordering and indexes coherent", async ({
  page,
}) => {
  await page.goto("/test/playwright/fixtures/mutations.html");
  await expect(page.locator(".mutations.slider")).toHaveClass(
    /slick-initialized/,
  );

  let state = await readState(page);
  expect(state.totalSlides).toBe(4);
  expect(state.dataIndexes).toEqual(["0", "1", "2", "3"]);

  await page.evaluate(() => {
    (window as typeof window & { mutationSlick: any }).mutationSlick.addSlide(
      '<div class="slide" data-keep="true">slide-5</div>',
    );
  });
  state = await readState(page);
  expect(state.totalSlides).toBe(5);
  expect(state.dataIndexes).toEqual(["0", "1", "2", "3", "4"]);
  expect(state.labels.at(-1)).toContain("slide-5");

  await page.evaluate(() => {
    (
      window as typeof window & { mutationSlick: any }
    ).mutationSlick.removeSlide(1);
  });
  state = await readState(page);
  expect(state.totalSlides).toBe(4);
  expect(state.dataIndexes).toEqual(["0", "2", "3", "4"]);
  expect(state.labels).toEqual(["slide-1", "slide-3", "slide-4", "slide-5"]);

  await page.evaluate(() => {
    (
      window as typeof window & { mutationSlick: any }
    ).mutationSlick.filterSlides((_index: number, slide: HTMLElement) => {
      const keep = slide.matches(".slide")
        ? slide.dataset.keep
        : slide.querySelector<HTMLElement>(".slide")?.dataset.keep;

      return keep === "true";
    });
  });
  state = await readState(page);
  expect(state.totalSlides).toBe(3);
  expect(state.dataIndexes).toEqual(["0", "2", "4"]);
  expect(state.labels).toEqual(["slide-1", "slide-3", "slide-5"]);

  await page.evaluate(() => {
    (
      window as typeof window & { mutationSlick: any }
    ).mutationSlick.unfilterSlides();
  });
  state = await readState(page);
  expect(state.totalSlides).toBe(4);
  expect(state.dataIndexes).toEqual(["0", "2", "3", "4"]);
  expect(state.labels).toEqual(["slide-1", "slide-3", "slide-4", "slide-5"]);
});
