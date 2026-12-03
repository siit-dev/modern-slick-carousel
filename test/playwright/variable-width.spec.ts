import { expect, test } from "@playwright/test";

type VariableWidthState = {
  currentIndex: string | null;
  currentLeft: number;
  listLeft: number;
  offset: number;
};

async function readState(
  page: Parameters<typeof test>[0]["page"],
): Promise<VariableWidthState> {
  return page.locator(".variable.slider").evaluate((slider) => {
    const list = slider.querySelector(".slick-list") as HTMLElement | null;
    const current = slider.querySelector(
      ".slick-current",
    ) as HTMLElement | null;
    const track = slider.querySelector(".slick-track") as HTMLElement | null;

    return {
      currentIndex: current?.getAttribute("data-slick-index") ?? null,
      currentLeft: current?.getBoundingClientRect().left ?? 0,
      listLeft: list?.getBoundingClientRect().left ?? 0,
      offset: track ? new DOMMatrixReadOnly(getComputedStyle(track).transform).m41 : 0,
    };
  });
}

test("variableWidth aligns the current slide at init and after navigation", async ({
  page,
}) => {
  await page.goto("/test/playwright/fixtures/variable-width.html");
  await expect(page.locator(".variable.slider")).toHaveClass(
    /slick-initialized/,
  );

  let state = await readState(page);
  expect(state.offset).not.toBe(0);
  expect(Math.abs(state.currentLeft - state.listLeft)).toBeLessThan(1);

  await page.locator(".variable.slider .slick-next").click();

  state = await readState(page);
  expect(state.currentIndex).toBe("1");
  expect(Math.abs(state.currentLeft - state.listLeft)).toBeLessThan(1);
});
