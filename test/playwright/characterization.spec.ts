import { expect, test } from "@playwright/test";
import {
  activeIndexes,
  current,
  destroy,
  dragMouse,
  fixture,
  getOption,
  goTo,
  listenerCounts,
  mount,
  next,
  pause,
  pauseClock,
  play,
  readEvents,
  recordEvents,
  tinyPng,
  trackOffset,
} from "./helpers";

const root = "#carousel";
const listSelector = "#carousel > .slick-list";
const instant = { rows: 0, speed: 0 };

for (const first of ["main", "thumbnails"] as const) {
  test(`asNavFor syncs in both directions when ${first} mounts first`, async ({
    page,
  }) => {
    await page.goto(fixture);
    await page.locator("#outside").evaluate((outside) => {
      outside.insertAdjacentHTML(
        "afterend",
        '<div id="thumbs" class="carousel"><div>A</div><div>B</div><div>C</div></div>',
      );
    });

    const mountMain = () =>
      mount(page, root, { ...instant, asNavFor: "#thumbs" });
    const mountThumbs = () =>
      mount(page, "#thumbs", {
        ...instant,
        asNavFor: root,
        focusOnSelect: true,
        slidesToShow: 2,
      });
    let main: number;
    let thumbs: number;
    if (first === "main") {
      main = await mountMain();
      await goTo(page, main, 2);
      thumbs = await mountThumbs();
    } else {
      thumbs = await mountThumbs();
      await goTo(page, thumbs, 2);
      main = await mountMain();
    }
    expect(await current(page, main)).toBe(2);
    expect(await current(page, thumbs)).toBe(2);

    // Return to the start so thumbnail 1 is visible (two thumbnails show at a time).
    await goTo(page, main, 0);
    expect(await current(page, thumbs)).toBe(0);
    await recordEvents(page, main, ["afterChange"]);
    await recordEvents(page, thumbs, ["afterChange"]);

    await page.locator('#thumbs .slick-slide[data-slick-index="1"]').click();
    expect(await current(page, main)).toBe(1);
    expect(await current(page, thumbs)).toBe(1);

    await next(page, main);
    expect(await current(page, main)).toBe(2);
    expect(await current(page, thumbs)).toBe(2);
    await expect(page.locator("#thumbs .slick-current")).toHaveText("C");
    const changes = [
      { name: "afterChange", currentSlide: 1 },
      { name: "afterChange", currentSlide: 2 },
    ];
    expect(await readEvents(page, main)).toEqual(changes);
    expect(await readEvents(page, thumbs)).toEqual(changes);
  });
}

for (const source of ["settings", "data-slick"] as const) {
  test(`asNavFor respects an explicit initialSlide from ${source}`, async ({ page }) => {
    await page.goto(fixture);
    await mount(page, root, { ...instant, initialSlide: 2 });
    const markup = source === "data-slick" ? ` data-slick='{"initialSlide":0}'` : "";
    const id = await mount(page, `<div${markup}><div>A</div><div>B</div><div>C</div></div>`, {
      ...instant, asNavFor: root, initialSlide: source === "settings" ? 0 : undefined,
    });
    expect(await current(page, id)).toBe(0);
  });
}

for (const infinite of [true, false]) {
  test(`asNavFor clamps alignment to ${infinite ? "the last slide" : "the finite viewport bound"}`, async ({ page }) => {
    await page.goto(fixture);
    await mount(page, root, { ...instant, initialSlide: 2 });
    const id = await mount(page, "<div><div>A</div><div>B</div></div>", {
      ...instant, asNavFor: root, infinite, slidesToShow: infinite ? 1 : 2,
    });
    expect(await current(page, id)).toBe(infinite ? 1 : 0);
  });
}

test("asNavFor aligns using the effective responsive slide count", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto(fixture);
  await mount(page, root, { ...instant, initialSlide: 2 });
  const id = await mount(page, "<div><div>A</div><div>B</div><div>C</div></div>", {
    ...instant, asNavFor: root, infinite: false,
    responsive: [{ breakpoint: 900, settings: { slidesToShow: 2 } }],
  });
  expect(await current(page, id)).toBe(1);
});

test.describe("autoplay", () => {
  const autoplaySpeed = 200;
  const autoplay = { ...instant, autoplay: true, autoplaySpeed };

  test.beforeEach(async ({ page }) => {
    await pauseClock(page);
    await page.goto(fixture);
  });

  test("advances at each autoplaySpeed boundary", async ({ page }) => {
    const id = await mount(page, root, autoplay);
    for (const [before, after] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ]) {
      await page.clock.runFor(autoplaySpeed - 1);
      expect(await current(page, id)).toBe(before);
      await page.clock.runFor(1);
      expect(await current(page, id)).toBe(after);
    }
  });

  for (const [option, selector] of [
    ["pauseOnHover", listSelector],
    ["pauseOnFocus", "#carousel .slick-current button"],
    ["pauseOnDotsHover", "#carousel .slick-dots li:first-child"],
  ] as const) {
    test(`${option} pauses and resumes autoplay`, async ({ page }) => {
      const id = await mount(page, root, {
        ...autoplay,
        dots: true,
        pauseOnHover: false,
        pauseOnFocus: false,
        pauseOnDotsHover: false,
        [option]: true,
      });
      if (option === "pauseOnFocus") await page.locator(selector).focus();
      else await page.locator(selector).hover();

      await page.clock.runFor(autoplaySpeed * 2);
      expect(await current(page, id)).toBe(0);
      expect(await page.evaluate((id) => window.__slicks.get(id)!.instance.paused, id)).toBe(false);

      if (option === "pauseOnFocus") await page.locator("#outside").focus();
      else await page.locator("#outside").hover();
      await page.clock.runFor(autoplaySpeed);
      expect(await current(page, id)).toBe(1);
    });
  }

  test("pause() stops autoplay and play() restarts it", async ({ page }) => {
    const id = await mount(page, root, autoplay);
    await page.clock.runFor(autoplaySpeed);
    expect(await current(page, id)).toBe(1);

    await pause(page, id);
    await page.clock.runFor(autoplaySpeed * 2);
    expect(await current(page, id)).toBe(1);

    await play(page, id);
    await page.clock.runFor(autoplaySpeed);
    expect(await current(page, id)).toBe(2);
  });
});

for (const [mode, options, afterRight, afterLeft] of [
  ["LTR", {}, 1, 0],
  ["RTL", { rtl: true }, 2, 0],
  ["accessibility disabled", { accessibility: false }, 0, 0],
] as const) {
  test(`keyboard arrows on the focused list with ${mode}`, async ({ page }) => {
    await page.goto(fixture);
    const id = await mount(page, root, { ...instant, ...options });
    const list = page.locator(listSelector);
    await expect(list).toHaveAttribute("tabindex", "-1");
    await list.focus();
    await expect(list).toBeFocused();
    await page.keyboard.press("ArrowRight");
    expect(await current(page, id)).toBe(afterRight);
    await page.keyboard.press("ArrowLeft");
    expect(await current(page, id)).toBe(afterLeft);
  });
}

test("ARIA describes the selected dot and keeps hidden slide buttons out of tab order", async ({
  page,
}) => {
  await page.goto(fixture);
  const id = await mount(page, root, {
    ...instant,
    infinite: false,
    arrows: false,
    dots: true,
  });
  await next(page, id);

  const slides = page.locator("#carousel .slick-slide");
  const dotList = page.locator("#carousel .slick-dots");
  const dots = dotList.getByRole("tab");
  await expect(dotList).toHaveAttribute("role", "tablist");
  await expect(dotList.locator('li[role="presentation"]')).toHaveCount(3);
  for (let index = 0; index < 3; index++) {
    const active = index === 1;
    const slide = slides.nth(index);
    const dot = dots.nth(index);
    await expect(slide).toHaveAttribute("role", "tabpanel");
    await expect(slide).toHaveAttribute("aria-hidden", String(!active));
    const button = slide.locator("button");
    if (active) expect(await button.getAttribute("tabindex")).toBeNull();
    else await expect(button).toHaveAttribute("tabindex", "-1");
    await expect(dot).toHaveAttribute(
      "aria-controls",
      (await slide.getAttribute("id"))!,
    );
    await expect(dot).toHaveAttribute("aria-label", `${index + 1} / 3`);
    await expect(dot).toHaveAttribute("tabindex", active ? "0" : "-1");
    expect(await dot.getAttribute("aria-selected")).toBe(
      active ? "true" : null,
    );
    await expect(slide).toHaveAttribute(
      "aria-describedby",
      (await dot.getAttribute("id"))!,
    );
  }

  await slides.nth(1).locator("button").focus();
  await page.keyboard.press("Tab");
  await expect(dots.nth(1)).toBeFocused();
});

test("accessibility disabled leaves only the list focus fallback", async ({
  page,
}) => {
  await page.goto(fixture);
  await mount(page, root, {
    ...instant,
    accessibility: false,
    arrows: false,
    dots: true,
    infinite: false,
  });
  const carousel = page.locator(root);
  await expect(
    carousel.locator(
      "[role], [tabindex]:not(.slick-list), [aria-controls], [aria-describedby], [aria-label], [aria-selected]",
    ),
  ).toHaveCount(0);
  await expect(carousel.locator(":scope > .slick-list")).toHaveAttribute("tabindex", "-1");
  // Slide visibility is maintained by core even with the tab behavior disabled.
  await expect(
    carousel.locator('.slick-slide[aria-hidden="true"]'),
  ).toHaveCount(2);
});

test("mobileFirst uses the highest matching breakpoint from unsorted settings", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.goto(fixture);
  await mount(page, root, {
    ...instant,
    mobileFirst: true,
    responsive: [
      { breakpoint: 900, settings: { slidesToShow: 3 } },
      { breakpoint: 500, settings: { slidesToShow: 2 } },
    ],
  });
  expect(await activeIndexes(page, root)).toEqual([0, 1, 2]);
  await page.setViewportSize({ width: 700, height: 600 });
  await expect.poll(() => activeIndexes(page, root)).toEqual([0, 1]);
  await page.setViewportSize({ width: 400, height: 600 });
  await expect.poll(() => activeIndexes(page, root)).toEqual([0]);
});

test("initialSlide starts on the configured slide", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, root, { ...instant, initialSlide: 2 });
  expect(await current(page, id)).toBe(2);
  expect(await activeIndexes(page, root)).toEqual([2]);
});

test("respondTo slider uses the container width at init", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 600 });
  await page.goto(fixture);
  const id = await mount(page, root, {
    ...instant,
    respondTo: "slider",
    responsive: [{ breakpoint: 800, settings: { slidesToShow: 2 } }],
  });
  expect(await getOption(page, id, "slidesToShow")).toBe(2);
  expect(await activeIndexes(page, root)).toEqual([0, 1]);
});

test("mouse drags navigate to the next and previous slides", async ({
  page,
}) => {
  await page.goto(fixture);
  const id = await mount(page, root, instant);
  const list = page.locator(listSelector);
  await dragMouse(page, list, -170);
  expect(await current(page, id)).toBe(1);
  await dragMouse(page, list, 170);
  expect(await current(page, id)).toBe(0);
});

for (const option of ["swipe", "draggable"] as const) {
  test(`mouse dragging is disabled by ${option}: false`, async ({ page }) => {
    await page.goto(fixture);
    const id = await mount(page, root, { ...instant, [option]: false });
    const offset = await trackOffset(page, root);
    await dragMouse(page, page.locator(listSelector), -170, async () => {
      expect(await trackOffset(page, root)).toBe(offset);
    });
    expect(await current(page, id)).toBe(0);
  });
}

test("touchThreshold distinguishes a short drag from a navigation drag", async ({
  page,
}) => {
  await page.goto(fixture);
  const id = await mount(page, root, { ...instant, touchThreshold: 4 });
  const list = page.locator(listSelector);
  await dragMouse(page, list, -140);
  expect(await current(page, id)).toBe(0);
  await dragMouse(page, list, -160);
  expect(await current(page, id)).toBe(1);
});

test("a non-infinite drag at the edge uses edgeFriction and emits edge", async ({
  page,
}) => {
  await page.goto(fixture);
  const id = await mount(page, root, {
    ...instant,
    infinite: false,
    edgeFriction: 0.25,
  });
  await recordEvents(page, id, ["edge"]);
  const offset = await trackOffset(page, root);
  await dragMouse(page, page.locator(listSelector), 160, async () => {
    expect((await trackOffset(page, root)) - offset).toBeCloseTo(40);
  });
  expect(await current(page, id)).toBe(0);
  expect(await trackOffset(page, root)).toBe(offset);
  expect(await readEvents(page, id)).toEqual([
    { name: "edge", direction: "right" },
  ]);
});

test("appendArrows, appendDots and node customPaging place functional controls outside", async ({
  page,
}) => {
  await page.goto(fixture);
  await page.locator("#outside").evaluate((outside) => {
    outside.insertAdjacentHTML(
      "afterend",
      '<div id="arrows"></div><div id="dots"></div>',
    );
  });
  const id = await mount(page, root, {
    ...instant,
    dots: true,
    appendArrows: { element: "#arrows" },
    appendDots: { element: "#dots" },
    customPaging: "button",
  });
  await expect(
    page.locator("#carousel .slick-arrow, #carousel .slick-dots"),
  ).toHaveCount(0);
  await page.locator("#arrows").getByRole("button", { name: "Next" }).click();
  expect(await current(page, id)).toBe(1);
  const lastDot = page
    .locator("#dots .slick-dots button")
    .filter({ hasText: "Page 3" });
  await lastDot.click();
  expect(await current(page, id)).toBe(2);
});

test("prevArrow and nextArrow accept and bind existing elements", async ({
  page,
}) => {
  await page.goto(fixture);
  await page.locator("#outside").evaluate((outside) => {
    outside.insertAdjacentHTML(
      "afterend",
      '<button id="backward">Back</button><button id="forward">Forward</button>',
    );
  });
  const id = await mount(page, root, {
    ...instant,
    prevArrow: { element: "#backward" },
    nextArrow: { element: "#forward" },
  });
  await page.locator("#forward").click();
  expect(await current(page, id)).toBe(1);
  await page.locator("#backward").click();
  expect(await current(page, id)).toBe(0);
});

for (const lazyLoad of ["ondemand", "anticipated", "progressive"] as const) {
  test(`core lazy loading with ${lazyLoad}`, async ({ page }) => {
    await page.goto(fixture);
    const requested = new Set<string>();
    await page.route("**/carousel-image-*.png", (route) => {
      const path = new URL(route.request().url()).pathname;
      requested.add(path);
      return path.endsWith("-b.png")
        ? route.fulfill({ status: 404 })
        : route.fulfill({ contentType: "image/png", body: tinyPng });
    });
    const [a, b, c, d] = ["a", "b", "c", "d"].map(
      (letter) => `/carousel-image-${letter}.png`,
    );
    const id = await mount(
      page,
      `<div id="lazy" class="carousel">${[a, b, c, d].map((src) => `<div class="panel"><img data-lazy="${src}" alt=""></div>`).join("")}</div>`,
      { ...instant, lazyLoad, infinite: false },
      {
        events: ["lazyLoaded", "lazyLoadError", "allImagesLoaded"],
      },
    );
    const read = () => readEvents(page, id);
    const loaded = (source: string) => ({ name: "lazyLoaded", source });
    const error = { name: "lazyLoadError", source: b };

    if (lazyLoad === "ondemand") {
      await expect.poll(read).toEqual([loaded(a)]);
      expect([...requested]).toEqual([a]);
      await next(page, id);
      await expect.poll(read).toEqual([loaded(a), error]);
    } else if (lazyLoad === "anticipated") {
      await expect
        .poll(read)
        .toEqual(expect.arrayContaining([loaded(a), error, loaded(d)]));
      expect(requested.has(c)).toBe(false);
    } else {
      await expect
        .poll(read)
        .toEqual([
          loaded(a),
          error,
          loaded(c),
          loaded(d),
          { name: "allImagesLoaded" },
        ]);
    }
  });
}

test("the constructor rejects a missing target and an initialized root", async ({
  page,
}) => {
  await page.goto(fixture);
  await expect(mount(page, "#missing")).rejects.toThrow(
    "target element not found",
  );
  const id = await mount(page, root, instant);
  await expect(mount(page, root, instant)).rejects.toThrow(
    "target is already initialized",
  );
  await next(page, id);
  expect(await current(page, id)).toBe(1);
});

for (const useCSS of [true, false]) {
  test(`destroy restores listener and scheduler counts with ${useCSS ? "CSS" : "JavaScript"} animation`, async ({
    page,
  }) => {
    const readCounts = await listenerCounts(page);
    await page.goto(fixture);
    const before = await readCounts(root);
    const settings = {
      rows: 0,
      autoplay: true,
      autoplaySpeed: 60_000,
      arrows: true,
      dots: true,
      accessibility: true,
      useCSS,
      speed: 10_000,
    };
    const idle = await mount(page, root, settings);
    const mounted = await readCounts();
    for (const key of ["window", "document", "root", "descendants"] as const) {
      expect(mounted.listeners[key]).toBeGreaterThan(before.listeners[key]);
    }
    expect(mounted.timers.intervals).toBeGreaterThan(before.timers.intervals);
    await destroy(page, idle);
    expect(await readCounts()).toEqual(before);

    const animating = await mount(page, root, settings);
    await next(page, animating);
    const running = (await readCounts()).timers;
    if (useCSS)
      expect(running.timeouts).toBeGreaterThan(before.timers.timeouts);
    else expect(running.frames).toBeGreaterThan(before.timers.frames);
    await destroy(page, animating);
    expect(await readCounts()).toEqual(before);
  });
}
