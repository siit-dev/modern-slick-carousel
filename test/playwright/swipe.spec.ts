import { expect, test, type Page } from "@playwright/test";
import { current, destroy, fixture, mount } from "./helpers";

async function drag(
  page: Page,
  selector: string,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`No bounding box for ${selector}`);

  await page.mouse.move(box.x + from.x, box.y + from.y);
  await page.mouse.down();
  await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 8 });
  await page.mouse.up();
}

async function currentIndex(
  page: Page,
  selector: string,
): Promise<string | null> {
  return page.locator(selector).evaluate((slider) => {
    return (
      slider
        .querySelector(".slick-current")
        ?.getAttribute("data-slick-index") ?? null
    );
  });
}

test("horizontal and vertical dragging change slides", async ({ page }) => {
  await page.goto("/test/playwright/fixtures/swipe.html");

  await expect(page.locator(".horizontal.slider")).toHaveClass(
    /slick-initialized/,
  );
  await expect(page.locator(".vertical.slider")).toHaveClass(
    /slick-initialized/,
  );

  expect(await currentIndex(page, ".horizontal.slider")).toBe("0");
  await drag(
    page,
    ".horizontal.slider .slick-list",
    { x: 240, y: 60 },
    { x: 40, y: 60 },
  );
  await page.waitForFunction(() => {
    return (
      document
        .querySelector(".horizontal.slider .slick-current")
        ?.getAttribute("data-slick-index") === "1"
    );
  });
  expect(await currentIndex(page, ".horizontal.slider")).toBe("1");

  expect(await currentIndex(page, ".vertical.slider")).toBe("0");
  await drag(
    page,
    ".vertical.slider .slick-list",
    { x: 120, y: 110 },
    { x: 120, y: 20 },
  );
  await page.waitForFunction(() => {
    return (
      document
        .querySelector(".vertical.slider .slick-current")
        ?.getAttribute("data-slick-index") === "1"
    );
  });
  expect(await currentIndex(page, ".vertical.slider")).toBe("1");
});

test("pen drag locks to the swipe axis and only suppresses its trailing click", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Trusted pen input uses Chromium's DevTools protocol");
  await page.goto(fixture);
  await page.locator("#carousel > .panel").evaluateAll((slides) => {
    for (const [index, slide] of slides.entries()) {
      slide.innerHTML = `<button style="width: 100%; height: 100px">Slide ${index + 1}</button>`;
      slide.querySelector("button")!.addEventListener("click", () => slide.setAttribute("data-clicked", "true"));
    }
  });
  const id = await mount(page, "#carousel", { rows: 0, speed: 0, infinite: false, draggable: false });
  const list = page.locator("#carousel > .slick-list");
  const active = list.locator(".slick-current");
  await page.evaluate(() => {
    let clicks = 0;
    document.addEventListener("click", () => document.body.setAttribute("data-captured-clicks", String(++clicks)), true);
  });
  const capturedClicks = async () => Number(await page.locator("body").getAttribute("data-captured-clicks"));
  const box = (await list.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  async function pen(dx: number, dy: number) {
    await session.send("Input.dispatchMouseEvent", {
      type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1, pointerType: "pen",
    });
    if (dx || dy) {
      await session.send("Input.dispatchMouseEvent", {
        type: "mouseMoved", x: x + dx, y: y + dy, buttons: 1, pointerType: "pen",
      });
    }
    await session.send("Input.dispatchMouseEvent", {
      type: "mouseReleased", x: x + dx, y: y + dy, button: "left", buttons: 0, clickCount: 1, pointerType: "pen",
    });
  }
  try {
    await pen(0, 170);
    expect(await current(page, id)).toBe(0);
    const before = await capturedClicks();
    await pen(-170, 0);
    expect(await current(page, id)).toBe(1);
    expect(await capturedClicks()).toBe(before + 1);
    await expect(list.locator("[data-clicked]")).toHaveCount(0);
    await pen(0, 0);
    await expect(active).toHaveAttribute("data-clicked", "true");
  } finally {
    await session.detach();
  }
});

test("pointer cancellation and destroy release the drag and restore its styles", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, "#carousel", { rows: 0, speed: 0, vertical: true, verticalSwiping: true });
  const list = page.locator("#carousel > .slick-list");
  const element = (await list.elementHandle())!;
  const snapshot = () => element.evaluate(list => ({
    action: list.style.getPropertyValue("touch-action"),
    dragging: list.classList.contains("dragging"),
  }));
  const trackTop = () => list.locator(":scope > .slick-track").evaluate(track =>
    new DOMMatrixReadOnly(getComputedStyle(track).transform).m42,
  );
  const original = await trackTop();
  const box = (await list.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.8;
  const startDrag = async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 45, { steps: 3 });
    expect(await snapshot()).toEqual({ action: "pan-x", dragging: true });
    expect(await trackTop()).not.toBe(original);
  };
  await list.evaluate(list => list.addEventListener("pointerdown", (event) => {
    list.setAttribute("data-pointer-id", String((event as PointerEvent).pointerId));
  }));
  await startDrag();
  await list.evaluate(list => list.dispatchEvent(new PointerEvent("pointercancel", {
    pointerId: Number(list.getAttribute("data-pointer-id")), bubbles: true,
  })));
  await page.mouse.up();
  expect(await snapshot()).toEqual({ action: "pan-x", dragging: false });
  expect(await trackTop()).toBe(original);
  expect(await current(page, id)).toBe(0);

  await startDrag();
  await destroy(page, id);
  await page.mouse.up();
  expect(await snapshot()).toEqual({ action: "", dragging: false });
});
