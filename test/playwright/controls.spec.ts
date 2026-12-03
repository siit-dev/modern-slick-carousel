import { expect, test } from "@playwright/test";

type ControlsState = {
  currentIndex: string | null;
  activeDotIndex: number;
  prevDisabled: boolean;
  nextDisabled: boolean;
  initialized: boolean;
  hasList: boolean;
};

async function readState(
  page: Parameters<typeof test>[0]["page"],
): Promise<ControlsState> {
  return page.locator(".controls.slider").evaluate((slider) => {
    const current = slider.querySelector(
      ".slick-current",
    ) as HTMLElement | null;
    const dots = Array.from(slider.querySelectorAll(".slick-dots li"));
    const prev = slider.querySelector(".slick-prev") as HTMLElement | null;
    const next = slider.querySelector(".slick-next") as HTMLElement | null;

    return {
      currentIndex: current?.getAttribute("data-slick-index") ?? null,
      activeDotIndex: dots.findIndex((dot) =>
        dot.classList.contains("slick-active"),
      ),
      prevDisabled: prev?.classList.contains("slick-disabled") ?? false,
      nextDisabled: next?.classList.contains("slick-disabled") ?? false,
      initialized: slider.classList.contains("slick-initialized"),
      hasList: !!slider.querySelector(".slick-list"),
    };
  });
}

test("arrows, dots, and destroy stay in sync in the browser", async ({
  page,
}) => {
  await page.goto("/test/playwright/fixtures/controls.html");
  await expect(page.locator(".controls.slider")).toHaveClass(
    /slick-initialized/,
  );

  let state = await readState(page);
  expect(state.currentIndex).toBe("0");
  expect(state.activeDotIndex).toBe(0);
  expect(state.prevDisabled).toBe(true);
  expect(state.nextDisabled).toBe(false);

  await page.locator(".controls.slider .slick-next").click();
  await page
    .locator(".controls.slider .slick-dots li:nth-child(4) button")
    .click();

  state = await readState(page);
  expect(state.currentIndex).toBe("3");
  expect(state.activeDotIndex).toBe(3);
  expect(state.prevDisabled).toBe(false);
  expect(state.nextDisabled).toBe(false);

  await page.locator(".controls.slider .slick-next").click();

  state = await readState(page);
  expect(state.currentIndex).toBe("4");
  expect(state.activeDotIndex).toBe(4);
  expect(state.nextDisabled).toBe(true);

  await page.evaluate(() => {
    (
      window as typeof window & { controlsSlick?: { destroy: () => void } }
    ).controlsSlick?.destroy();
  });

  state = await readState(page);
  expect(state.initialized).toBe(false);
  expect(state.hasList).toBe(false);
});
