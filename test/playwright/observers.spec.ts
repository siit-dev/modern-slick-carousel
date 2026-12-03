import { expect, test, type Page } from "@playwright/test";
import {
  current,
  destroy,
  fixture,
  getOption,
  listenerCounts,
  mount,
  pause,
  pauseClock,
  play,
  readEvents,
  setOption,
  slideWidths,
} from "./helpers";

const root = "#carousel";
const instant = { rows: 0, speed: 0 };

function resizeContainer(page: Page, width: number) {
  return page.locator("#container").evaluate((element, width) => {
    element.style.width = `${width}px`;
  }, width);
}

function showContainer(page: Page, visible: boolean) {
  return page.locator("#container").evaluate((element, visible) => {
    element.style.display = visible ? "" : "none";
  }, visible);
}

async function wrapCarousel(page: Page) {
  await page.locator(root).evaluate((element) => {
    const container = document.createElement("div");
    container.id = "container";
    element.before(container);
    container.append(element);
  });
  await resizeContainer(page, 480);
}

function letBrowserRender(page: Page) {
  return page.evaluate(async () => {
    for (let frame = 0; frame < 5; frame++) {
      await new Promise(requestAnimationFrame);
    }
  });
}

test.describe("observeResize", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(fixture);
    await wrapCarousel(page);
  });

  test("container-only resize updates slide widths without repeated layout", async ({ page }) => {
    await page.addStyleTag({ content: ".panel { min-height: 0; aspect-ratio: 2; }" });
    const id = await mount(page, root, { ...instant, adaptiveHeight: true }, { events: ["setPosition"] });
    await letBrowserRender(page);
    expect(await slideWidths(page, root)).toEqual([480, 480, 480]);
    const viewport = await page.evaluate(() => innerWidth);
    const before = (await readEvents(page, id)).length;
    await resizeContainer(page, 360);
    await expect.poll(() => slideWidths(page, root)).toEqual([360, 360, 360]);
    await expect(page.locator(`${root} .slick-list`)).toHaveCSS("height", "180px");
    await letBrowserRender(page);
    expect(await page.evaluate(() => innerWidth)).toBe(viewport);
    expect((await readEvents(page, id)).length - before).toBe(1);
  });

  test("an initially hidden tab lays out on its first reveal", async ({ page }) => {
    await showContainer(page, false);
    const id = await mount(page, root, instant, { events: ["setPosition"] });
    expect(await readEvents(page, id)).toEqual([]);
    await showContainer(page, true);
    await expect.poll(() => slideWidths(page, root)).toEqual([480, 480, 480]);
    expect(await readEvents(page, id)).toEqual([{ name: "setPosition" }]);
  });

  test("revealing the previous width still triggers a layout", async ({ page }) => {
    const id = await mount(page, root, instant, { events: ["setPosition"] });
    await letBrowserRender(page);
    const before = (await readEvents(page, id)).length;
    await showContainer(page, false);
    await letBrowserRender(page);
    expect(await readEvents(page, id)).toHaveLength(before);
    await showContainer(page, true);
    await expect.poll(async () => (await readEvents(page, id)).length).toBe(before + 1);
    expect(await slideWidths(page, root)).toEqual([480, 480, 480]);
  });

  test("container, window and orientation notifications share one layout frame", async ({ page }) => {
    const id = await mount(page, root, instant, { events: ["setPosition"] });
    await letBrowserRender(page);
    const before = (await readEvents(page, id)).length;
    await page.locator("#container").evaluate((container) => {
      container.style.width = "360px";
      dispatchEvent(new Event("resize"));
      dispatchEvent(new Event("orientationchange"));
    });
    await expect.poll(() => slideWidths(page, root)).toEqual([360, 360, 360]);
    await letBrowserRender(page);
    expect(await readEvents(page, id)).toHaveLength(before + 1);
  });

  for (const respondTo of ["slider", "min"] as const) {
    test(`respondTo "${respondTo}" applies breakpoints on container-only resize`, async ({ page }) => {
      const id = await mount(page, root, {
        ...instant, respondTo, slidesToShow: 2,
        responsive: [{ breakpoint: 400, settings: { slidesToShow: 1 } }],
      }, { events: ["breakpoint"] });
      expect(await slideWidths(page, root)).toEqual([240, 240, 240]);
      await resizeContainer(page, 360);
      await expect.poll(() => getOption(page, id, "slidesToShow")).toBe(1);
      expect(await slideWidths(page, root)).toEqual([360, 360, 360]);
      await resizeContainer(page, 480);
      await expect.poll(() => getOption(page, id, "slidesToShow")).toBe(2);
      expect(await slideWidths(page, root)).toEqual([240, 240, 240]);
      expect(await readEvents(page, id)).toEqual([
        { name: "breakpoint", breakpoint: 400 },
        { name: "breakpoint", breakpoint: null },
      ]);
    });
  }

  test("setting observeResize to false leaves viewport handling active", async ({ page }) => {
    const id = await mount(page, root, instant, { events: ["reInit"] });
    await setOption(page, id, "observeResize", false, false);
    expect(await readEvents(page, id)).toEqual([{ name: "reInit" }]);
    await resizeContainer(page, 360);
    await letBrowserRender(page);
    expect(await slideWidths(page, root)).toEqual([480, 480, 480]);
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ ...viewport, width: viewport.width - 1 });
    await expect.poll(() => slideWidths(page, root)).toEqual([360, 360, 360]);
    await setOption(page, id, "observeResize", true, false);
    await resizeContainer(page, 420);
    await expect.poll(() => slideWidths(page, root)).toEqual([420, 420, 420]);
  });
});

test("destroy cancels a queued resize and disconnects both observers", async ({ page }) => {
  const resources = await listenerCounts(page);
  await page.goto(fixture);
  await wrapCarousel(page);
  const baseline = await resources(root);
  // Dispatch after Slick receives delivery, before the scheduled frame can run.
  await page.evaluate(() => {
    const NativeResizeObserver = ResizeObserver;
    window.ResizeObserver = class extends NativeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        super((entries, observer) => {
          callback(entries, observer);
          if (entries[0].contentRect.width === 360) dispatchEvent(new Event("test:resize-delivered"));
        });
      }
    };
  });
  const id = await mount(page, root, { ...instant, autoplay: true, pauseOnOutOfView: true });
  await letBrowserRender(page);
  // Compare with the pre-mount baseline: the page itself may own observers.
  expect((await resources()).observers).toEqual({
    resize: baseline.observers.resize + 1,
    intersection: baseline.observers.intersection + 1,
    mutation: baseline.observers.mutation,
  });
  const queued = await page.evaluate(async () => {
    const path = "/dist/modern-slick.js";
    const { default: Slick } = await import(path);
    const root = document.querySelector("#carousel")!;
    return new Promise<number>((resolve) => {
      window.addEventListener("test:resize-delivered", () => {
        const queued = window.__slickResources!.read().timers.frames;
        Slick.getInstance(root)!.destroy();
        resolve(queued);
      }, { once: true });
      document.querySelector<HTMLElement>("#container")!.style.width = "360px";
    });
  });
  expect(queued).toBe(baseline.timers.frames + 1);
  expect(await resources()).toEqual(baseline);
  expect(await page.evaluate((id) => window.__slicks.get(id)!.instance.destroyed, id)).toBe(true);
});

function scrollCarousel(page: Page, visible: boolean | number) {
  // Observe real scroll visibility while autoplay timers use the virtual clock.
  return page.locator(root).evaluate((element, visible) => new Promise<void>((resolve) => {
    const tolerance = 0.02;
    const observer = new IntersectionObserver(([entry]) => {
      const reached = typeof visible === "number"
        ? Math.abs(entry.intersectionRatio - visible) <= tolerance
        : entry.isIntersecting === visible;
      if (!reached) return;
      observer.disconnect();
      resolve();
    }, { threshold: typeof visible === "number"
      ? [Math.max(0, visible - tolerance), Math.min(1, visible + tolerance)]
      : 0 });
    observer.observe(element);
    if (typeof visible === "number") {
      const { top, height } = element.getBoundingClientRect();
      scrollTo(0, scrollY + top + height * (1 - visible));
    } else {
      scrollTo(0, visible ? 0 : innerHeight * 2);
    }
  }), visible);
}

test.describe("pauseOnOutOfView", () => {
  const autoplay = { ...instant, autoplay: true, autoplaySpeed: 200, pauseOnOutOfView: true };
  const tick = (page: Page) => page.clock.runFor(200);

  test.beforeEach(async ({ page }) => {
    await pauseClock(page);
    await page.goto(fixture);
    await page.locator("body").evaluate((body) => { body.style.minHeight = "400vh"; });
  });

  test("scrolling out of view pauses autoplay and scrolling back resumes it", async ({ page }) => {
    const id = await mount(page, root, autoplay);
    await scrollCarousel(page, true);
    await tick(page);
    expect(await current(page, id)).toBe(1);
    await scrollCarousel(page, false);
    await tick(page);
    expect(await current(page, id)).toBe(1);
    await scrollCarousel(page, true);
    await tick(page);
    expect(await current(page, id)).toBe(2);
  });

  test("autoplay follows the visible fraction and updates after setOption", async ({ page }) => {
    const id = await mount(page, root, { ...autoplay, arrows: false, pauseOnOutOfView: 0.5 });
    await scrollCarousel(page, 0.3);
    await tick(page);
    expect(await current(page, id)).toBe(0);
    await scrollCarousel(page, 0.7);
    await tick(page);
    expect(await current(page, id)).toBe(1);
    await scrollCarousel(page, 0.3);
    await tick(page);
    expect(await current(page, id)).toBe(1);

    await setOption(page, id, "pauseOnOutOfView", 0.8, false);
    await scrollCarousel(page, 0.7);
    await tick(page);
    expect(await current(page, id)).toBe(1);
    await setOption(page, id, "pauseOnOutOfView", 0.7, false);
    await scrollCarousel(page, 0.7);
    await tick(page);
    expect(await current(page, id)).toBe(2);
  });

  test("numeric thresholds are clamped and zero still pauses offscreen", async ({ page }) => {
    const id = await mount(page, root, { ...autoplay, pauseOnOutOfView: 2 });
    expect(await getOption(page, id, "pauseOnOutOfView")).toBe(1);
    await scrollCarousel(page, 0.7);
    await tick(page);
    expect(await current(page, id)).toBe(0);
    await scrollCarousel(page, 1);
    await tick(page);
    expect(await current(page, id)).toBe(1);

    await setOption(page, id, "pauseOnOutOfView", -1, false);
    expect(await getOption(page, id, "pauseOnOutOfView")).toBe(0);
    await scrollCarousel(page, false);
    await tick(page);
    expect(await current(page, id)).toBe(1);
    await scrollCarousel(page, 0.3);
    await tick(page);
    expect(await current(page, id)).toBe(2);
  });

  test("manual pause survives returning to view and a rebuild", async ({ page }) => {
    const id = await mount(page, root, autoplay);
    await scrollCarousel(page, false);
    await pause(page, id);
    await setOption(page, id, "arrows", false, false);
    await scrollCarousel(page, true);
    await tick(page);
    expect(await current(page, id)).toBe(0);
    await play(page, id);
    await tick(page);
    expect(await current(page, id)).toBe(1);
  });

  test("returning to view leaves an active hover pause in place", async ({ page }) => {
    const id = await mount(page, root, autoplay);
    const list = page.locator(`${root} .slick-list`);
    await scrollCarousel(page, false);
    await tick(page);
    // Keep a hover pause active across the observer's transition to visible.
    await list.dispatchEvent("mouseenter");
    await scrollCarousel(page, true);
    await tick(page);
    expect(await current(page, id)).toBe(0);
    await list.dispatchEvent("mouseleave");
    await tick(page);
    expect(await current(page, id)).toBe(1);
  });

  test("focus continues to block autoplay after a rebuild and reveal", async ({ page }) => {
    const id = await mount(page, root, autoplay);
    const button = page.locator(`${root} .slick-current button`);
    await scrollCarousel(page, true);
    await button.focus();
    await page.clock.runFor(1);
    await scrollCarousel(page, false);
    await setOption(page, id, "arrows", false, false);
    await scrollCarousel(page, true);
    await expect(button).toBeFocused();
    await tick(page);
    expect(await current(page, id)).toBe(0);
    await page.locator("#outside").focus();
    await tick(page);
    expect(await current(page, id)).toBe(1);
  });

  test("a hidden page blocks autoplay even when the root intersects", async ({ page }) => {
    await page.evaluate(() => Object.defineProperty(document, "hidden", { configurable: true, value: true }));
    const id = await mount(page, root, autoplay);
    await scrollCarousel(page, true);
    await tick(page);
    expect(await current(page, id)).toBe(0);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await tick(page);
    expect(await current(page, id)).toBe(1);
  });

  test("pauseOnOutOfView false keeps autoplay running offscreen", async ({ page }) => {
    const id = await mount(page, root, { ...autoplay, pauseOnOutOfView: false });
    await scrollCarousel(page, false);
    await tick(page);
    expect(await current(page, id)).toBe(1);
  });
});
