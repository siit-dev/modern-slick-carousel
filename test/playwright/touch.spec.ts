import { expect, test, type Page } from "@playwright/test";
import { current, fixture, mount, readEvents, recordEvents } from "./helpers";

async function swipe(page: Page, dx: number, dy: number) {
  const box = await page.locator("#carousel > .slick-list").boundingBox();
  if (!box) throw new Error("The touch target has no bounding box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (const fraction of [0.25, 0.5, 1]) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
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

test("the scroll indicator follows arrow taps and a touch swipe", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, "#carousel", { rows: 0, scrollIndicator: true }, {
    events: ["afterChange"],
  });
  const thumb = page.locator(".slick-indicator-thumb");
  const initial = (await thumb.boundingBox())!;
  const changes: number[] = [];
  async function expectSettled(index: number) {
    changes.push(index);
    await expect.poll(async () => (await readEvents(page, id)).map(e => e.currentSlide)).toEqual(changes);
    expect(await current(page, id)).toBe(index);
    expect((await thumb.boundingBox())!.x).toBeCloseTo(initial.x + index * initial.width, 0);
  }

  await page.locator(".slick-indicator .slick-next").tap();
  await expectSettled(1);
  await swipe(page, -180, 0);
  await expectSettled(2);
  await page.locator(".slick-indicator .slick-prev").tap();
  await expectSettled(1);
});

test("a vertical touch swipe does not navigate", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, "#carousel", { rows: 0, speed: 0 });
  await recordEvents(page, id, ["beforeChange", "swipe"]);
  await swipe(page, 0, 170);
  expect(await current(page, id)).toBe(0);
  expect(await readEvents(page, id)).toEqual([]);
});
