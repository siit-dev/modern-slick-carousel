import { expect, test } from "@playwright/test";

type FadeState = {
  currentIndex: string | null;
  currentOpacity: string;
  previousOpacity: string;
};

type AdaptiveState = {
  currentIndex: string | null;
  listHeight: number;
  currentHeight: number;
};

async function readFadeState(
  page: Parameters<typeof test>[0]["page"],
): Promise<FadeState> {
  return page.locator(".fade.slider").evaluate((slider) => {
    const current = slider.querySelector(
      ".slick-current",
    ) as HTMLElement | null;
    const previous = slider.querySelector(
      '.slick-slide[data-slick-index="0"]',
    ) as HTMLElement | null;

    return {
      currentIndex: current?.getAttribute("data-slick-index") ?? null,
      currentOpacity: current ? getComputedStyle(current).opacity : "",
      previousOpacity: previous ? getComputedStyle(previous).opacity : "",
    };
  });
}

async function readAdaptiveState(
  page: Parameters<typeof test>[0]["page"],
): Promise<AdaptiveState> {
  return page.locator(".adaptive.slider").evaluate((slider) => {
    const list = slider.querySelector(".slick-list") as HTMLElement | null;
    const current = slider.querySelector(
      ".slick-current",
    ) as HTMLElement | null;

    return {
      currentIndex: current?.getAttribute("data-slick-index") ?? null,
      listHeight: list?.getBoundingClientRect().height ?? 0,
      currentHeight: current?.getBoundingClientRect().height ?? 0,
    };
  });
}

test("fade and adaptiveHeight transitions reach the expected final state", async ({
  page,
}) => {
  await page.goto("/test/playwright/fixtures/transitions.html");

  await expect(page.locator(".fade.slider")).toHaveClass(/slick-initialized/);
  await expect(page.locator(".adaptive.slider")).toHaveClass(
    /slick-initialized/,
  );

  const fadeState = await readFadeState(page);
  expect(fadeState.currentIndex).toBe("0");
  expect(fadeState.currentOpacity).toBe("1");

  await page.locator(".fade.slider .slick-next").click();
  await expect.poll(() => readFadeState(page)).toEqual({
    currentIndex: "1",
    currentOpacity: "1",
    previousOpacity: "0",
  });

  const adaptiveState = await readAdaptiveState(page);
  expect(adaptiveState.currentIndex).toBe("0");
  expect(
    Math.abs(adaptiveState.listHeight - adaptiveState.currentHeight),
  ).toBeLessThan(1);

  await page.locator(".adaptive.slider .slick-next").click();
  await expect.poll(async () => {
    const state = await readAdaptiveState(page);
    return state.currentIndex === "1" &&
      Math.abs(state.listHeight - state.currentHeight) < 1;
  }).toBe(true);
});
