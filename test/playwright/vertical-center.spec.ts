import { expect, test } from "@playwright/test";

type VerticalState = {
  currentIndex: string | null;
  centerDelta: number;
};

async function readState(
  page: Parameters<typeof test>[0]["page"],
  selector: string,
): Promise<VerticalState> {
  return page.locator(selector).evaluate((slider) => {
    const list = slider.querySelector(".slick-list") as HTMLElement | null;
    const current = slider.querySelector(
      ".slick-current",
    ) as HTMLElement | null;

    const listRect = list?.getBoundingClientRect();
    const currentRect = current?.getBoundingClientRect();
    const listCenter = listRect ? listRect.top + listRect.height / 2 : 0;
    const currentCenter = currentRect
      ? currentRect.top + currentRect.height / 2
      : 0;

    return {
      currentIndex: current?.getAttribute("data-slick-index") ?? null,
      centerDelta: currentCenter - listCenter,
    };
  });
}

const cases = [
  ".vertical-center-4",
  ".vertical-center-3",
  ".vertical-center-2",
  ".vertical-center",
] as const;

const CENTER_TOLERANCE_PX = 15;

test("vertical center sliders stay visually centered on init", async ({
  page,
}) => {
  await page.goto("/demo/");

  for (const selector of cases) {
    await expect(page.locator(selector)).toHaveClass(/slick-initialized/);

    const state = await readState(page, selector);
    expect(state.currentIndex).toBe("0");
    expect(Math.abs(state.centerDelta)).toBeLessThan(CENTER_TOLERANCE_PX);
  }
});
