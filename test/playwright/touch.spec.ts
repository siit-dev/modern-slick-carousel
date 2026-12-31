import { expect, test, type Page } from "@playwright/test";
import { current, fixture, mount, readEvents, recordEvents } from "./helpers";

async function swipe(page: Page, dx: number, dy: number, { settle = false } = {}) {
  const box = await page.locator("#carousel > .slick-list").boundingBox();
  if (!box) throw new Error("The touch target has no bounding box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  // Linux Chromium can consume the next tap to cancel a fling. For a swipe
  // followed by a tap, let the finger slow down before lifting. CDP uses seconds.
  const start = Date.now() / 1000 - 0.4;
  const moves = settle ? [0.25, 0.5, 0.995, 1] : [0.25, 0.5, 1];
  try {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      timestamp: settle ? start : undefined,
      touchPoints: [{ x, y }],
    });
    for (const fraction of moves) {
      const elapsed = fraction === 1 ? 0.36 : fraction * 0.2;
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        timestamp: settle ? start + elapsed : undefined,
        touchPoints: [{ x: x + dx * fraction, y: y + dy * fraction }],
      });
    }
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await session.detach();
  }
}

test("touch swipes left and right navigate in opposite directions", async ({
  page,
}) => {
  await page.goto(fixture);
  const id = await mount(page, "#carousel", { rows: 0, speed: 0 });
  await recordEvents(page, id, ["swipe"]);
  await swipe(page, -180, 0);
  expect(await current(page, id)).toBe(1);
  await swipe(page, 180, 0);
  expect(await current(page, id)).toBe(0);
  expect(await readEvents(page, id)).toEqual([
    { name: "swipe", direction: "left" },
    { name: "swipe", direction: "right" },
  ]);
});

for (const { label, options, dx, dy, touchAction } of [
  {
    label: "a vertical layout swipes horizontally by default",
    options: { vertical: true },
    dx: -180,
    dy: 0,
    touchAction: "pan-y",
  },
  {
    label: "verticalSwiping on a horizontal layout swipes vertically",
    options: { verticalSwiping: true },
    dx: 0,
    dy: -170,
    touchAction: "pan-x",
  },
]) {
  test(`touch-action follows the swipe axis: ${label}`, async ({ page }) => {
    await page.goto(fixture);
    const id = await mount(page, "#carousel", { rows: 0, speed: 0, ...options });
    const listTouchAction = await page
      .locator("#carousel > .slick-list")
      .evaluate((list) => (list as HTMLElement).style.touchAction);
    expect(listTouchAction).toBe(touchAction);
    await swipe(page, dx, dy);
    expect(await current(page, id)).toBe(1);
  });
}

for (const gesture of ["next arrow tap", "swipe"]) {
  test(`the scroll indicator follows a ${gesture} and a tap on Previous`, async ({ page }) => {
    await page.goto(fixture);
    const id = await mount(page, "#carousel", { rows: 0, speed: 0, scrollIndicator: true });
    const thumb = page.locator(".slick-indicator-thumb");
    const initial = (await thumb.boundingBox())!;
    if (gesture === "swipe") await swipe(page, -180, 0, { settle: true });
    else await page.locator(".slick-indicator .slick-next").tap();
    await expect.poll(() => current(page, id)).toBe(1);
    expect((await thumb.boundingBox())!.x).toBeCloseTo(initial.x + initial.width, 0);
    await page.locator(".slick-indicator .slick-prev").tap();
    await expect.poll(() => current(page, id)).toBe(0);
    expect((await thumb.boundingBox())!.x).toBeCloseTo(initial.x, 0);
  });
}

test("a vertical touch swipe does not navigate", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, "#carousel", { rows: 0, speed: 0 });
  await recordEvents(page, id, ["beforeChange", "swipe"]);
  await swipe(page, 0, 170);
  expect(await current(page, id)).toBe(0);
  expect(await readEvents(page, id)).toEqual([]);
});
