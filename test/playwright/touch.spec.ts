import { expect, test, type Page } from "@playwright/test";
import { current, fixture, mount, readEvents, recordEvents } from "./helpers";

async function swipe(page: Page, dx: number, dy: number, settled = false) {
  const box = await page.locator("#carousel > .slick-list").boundingBox();
  if (!box) throw new Error("The touch target has no bounding box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  const start = Date.now() / 1000 - 0.4;
  try {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      timestamp: settled ? start : undefined,
      touchPoints: [{ x, y }],
    });
    for (const fraction of (settled ? [0.25, 0.5, 0.995, 1] : [0.25, 0.5, 1])) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        timestamp: settled ? start + (fraction === 1 ? 0.36 : fraction * 0.2) : undefined,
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

test("the scroll indicator follows both arrow taps", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, "#carousel", { rows: 0, speed: 0, scrollIndicator: true });
  const thumb = page.locator(".slick-indicator-thumb");
  const initial = (await thumb.boundingBox())!;
  await page.locator(".slick-indicator .slick-next").tap();
  await expect.poll(() => current(page, id)).toBe(1);
  expect((await thumb.boundingBox())!.x).toBeCloseTo(initial.x + initial.width, 0);
  await page.locator(".slick-indicator .slick-prev").tap();
  await expect.poll(() => current(page, id)).toBe(0);
  expect((await thumb.boundingBox())!.x).toBeCloseTo(initial.x, 0);
});

test("the scroll indicator follows a touch swipe", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, "#carousel", { rows: 0, speed: 0, scrollIndicator: true });
  const thumb = page.locator(".slick-indicator-thumb");
  const initial = (await thumb.boundingBox())!;
  await swipe(page, -180, 0);
  expect(await current(page, id)).toBe(1);
  expect((await thumb.boundingBox())!.x).toBeCloseTo(initial.x + initial.width, 0);
});

test("a vertical touch swipe does not navigate", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, "#carousel", { rows: 0, speed: 0 });
  await recordEvents(page, id, ["beforeChange", "swipe"]);
  await swipe(page, 0, 170);
  expect(await current(page, id)).toBe(0);
  expect(await readEvents(page, id)).toEqual([]);
});

test("trace the first touch after a swipe with and without the indicator", async ({ page }) => {
  for (const [mode, selector] of [
    ["baseline", "#outside"], ["baseline", ".slick-prev"], ["indicator", ".slick-prev"],
    ["indicator", ".slick-next"], ["settled", ".slick-prev"], ["themed", ".slick-prev"],
  ]) {
    await page.goto(fixture);
    if (mode === "themed") await page.addStyleTag({ url: "/slick/slick-theme.css" });
    const id = await mount(page, "#carousel", { rows: 0, speed: 0, scrollIndicator: mode !== "baseline" });
    await page.evaluate(() => {
      const events: string[] = [];
      Object.assign(window, { inputEvents: events });
      for (const name of ["pointerdown", "pointerup", "pointercancel", "click"]) {
        document.addEventListener(name, e => {
          const el = e.target as HTMLElement;
          events.push(name + ":" + (el.id || el.className));
        }, true);
      }
    });
    await swipe(page, -180, 0, mode === "settled");
    await page.locator(selector).tap();
    const events = await page.evaluate(() => (window as any).inputEvents as string[]);
    console.log("gesture evidence", mode, selector, JSON.stringify(events), await current(page, id));
    expect.soft(events.some(name => name.startsWith("click:")), mode + " " + selector).toBe(true);
  }
});
