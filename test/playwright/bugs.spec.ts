import { expect, test, type Page } from "@playwright/test";
import {
  activeIndexes,
  addSlide,
  current,
  destroy,
  dragMouse,
  filterSlides,
  fixture,
  getOption,
  goTo,
  hasInstance,
  ids,
  listenerCounts,
  mount,
  next,
  pauseClock,
  readEvents,
  recordEvents,
  setOption,
  setPosition,
  slideWidths,
  tinyPng,
  trackOffset,
} from "./helpers";

const root = "#carousel";
const listSelector = "#carousel > .slick-list";
const originalSlides =
  "#carousel > .slick-list > .slick-track > .slick-slide:not(.slick-cloned)";
const instant = { rows: 0, speed: 0 };

// Mark expected failures at the assertion so a setup error still fails the suite.
for (const resize of [false, true]) {
  test(`01 restores the same filtered slides on destroy${resize ? " after a breakpoint refresh" : ""}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 600 });
    await page.goto(fixture);
    const carousel = page.locator(root);
    await carousel
      .locator(":scope > div")
      .nth(1)
      .evaluate((slide) => slide.classList.add("excluded"));
    const original = await carousel.evaluateHandle((element) =>
      Array.from(element.children),
    );
    const id = await mount(page, root, {
      ...instant,
      infinite: false,
      responsive: [{ breakpoint: 900, settings: { slidesToShow: 2 } }],
    });
    await filterSlides(page, id, ":not(.excluded)");
    await expect(page.locator(originalSlides)).toHaveText(["A", "C"]);
    if (resize) {
      await recordEvents(page, id, ["breakpoint"]);
      await page.setViewportSize({ width: 700, height: 600 });
      await expect
        .poll(() => readEvents(page, id))
        .toEqual([{ name: "breakpoint", breakpoint: 900 }]);
    }

    await destroy(page, id);
    const restored = await carousel.evaluate(
      (element, before) =>
        Array.from(element.children).map((child, index) => ({
          text: child.textContent,
          sameNode: child === before[index],
        })),
      original,
    );
    await original.dispose();

    // BUG(4.0): Destroy discards slides that were filtered out — remove test.fail() when fixed
    test.fail();
    expect(restored).toEqual(
      ["A", "B", "C"].map((text) => ({ text, sameNode: true })),
    );
  });
}

test("02 a thrown paging callback rolls back init and allows retry", async ({
  page,
}) => {
  await page.goto(fixture);
  await expect(
    mount(page, root, { ...instant, dots: true, customPaging: "throw" }),
  ).rejects.toThrow("Paging callback failed");

  const initialized = await page
    .locator(root)
    .evaluate((element) => element.classList.contains("slick-initialized"));
  const listCount = await page.locator(listSelector).count();
  const registered = await hasInstance(page, root);
  let retryIndex: number | null;
  try {
    retryIndex = await current(page, await mount(page, root, instant));
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes("target is already initialized")
    )
      throw error;
    retryIndex = null;
  }

  // BUG(4.0): A failed constructor leaves DOM and instance registration behind — remove test.fail() when fixed
  test.fail();
  expect({ initialized, listCount, registered, retryIndex }).toEqual({
    initialized: false,
    listCount: 0,
    registered: false,
    retryIndex: 0,
  });
});

test("03 slide widths use layout dimensions under a scaled ancestor", async ({
  page,
}) => {
  await page.goto(fixture);
  const layoutWidth = await page.locator(root).evaluate((carousel) => {
    const wrapper = document.createElement("div");
    wrapper.style.cssText =
      "width: 600px; transform: scale(0.5); transform-origin: top left";
    carousel.before(wrapper);
    wrapper.append(carousel);
    return wrapper.offsetWidth;
  });
  expect(layoutWidth).toBe(600);
  await mount(page, root, { ...instant, slidesToShow: 2 });
  const widths = await slideWidths(page, root);
  expect(widths).toHaveLength(3);

  // BUG(4.0): Slide sizing uses transformed bounding rectangles — remove test.fail() when fixed
  test.fail();
  expect(
    widths.every((width) => Math.abs(width - 300) <= 1),
    `Widths: ${widths}`,
  ).toBe(true);
});

test("04 hidden center mode writes no negative inline slide widths and remeasures when shown", async ({
  page,
}) => {
  await page.goto(fixture);
  const carousel = page.locator(root);
  await carousel.evaluate((element) => {
    element.style.display = "none";
  });
  const id = await mount(page, root, {
    ...instant,
    centerMode: true,
    centerPadding: "60px",
  });
  const hiddenWidths = await carousel
    .locator(".slick-slide")
    .evaluateAll((slides) =>
      slides.map((slide) => (slide as HTMLElement).style.width),
    );
  expect(hiddenWidths.length).toBeGreaterThan(0);

  await carousel.evaluate((element) => {
    element.style.display = "";
  });
  await setPosition(page, id);
  const visibleWidths = await slideWidths(page, root);
  // Browsers discard invalid negative CSS widths, so an unset width is valid here.
  expect(
    hiddenWidths.every(
      (width) => width === "" || Number.parseFloat(width) >= 0,
    ),
  ).toBe(true);
  expect(visibleWidths).toHaveLength(3);
  expect(
    visibleWidths.every((width) => Math.abs(width - 480) <= 1),
    `Widths: ${visibleWidths}`,
  ).toBe(true);
});

test("05 keyboard navigation continues when the focused slide becomes hidden", async ({
  page,
}) => {
  await page.goto(fixture);
  const id = await mount(page, root, { ...instant, slidesToShow: 1 });
  const firstButton = page.locator("#carousel .slick-current button");
  await firstButton.focus();
  await expect(firstButton).toBeFocused();
  await page.keyboard.press("ArrowRight");
  expect(await current(page, id)).toBe(1);
  await page.keyboard.press("ArrowRight");
  const finalIndex = await current(page, id);

  // BUG(4.0): Moving off the focused slide leaves focus outside the carousel — remove test.fail() when fixed
  test.fail();
  expect(finalIndex).toBe(2);
});

test.describe("06 generated ARIA relationships", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(fixture);
    for (let carousel = 0; carousel < 11; carousel++) {
      const slides = Array.from(
        { length: 11 },
        (_, i) => `<div>Slide ${i + 1}</div>`,
      );
      await mount(page, `<div class="carousel">${slides.join("")}</div>`, {
        ...instant,
        dots: true,
        infinite: false,
      });
    }
  });

  test("IDs are unique across 11 carousels with 11 slides each", async ({
    page,
  }) => {
    const allIds = await ids(page);
    const duplicates = allIds.filter(
      (id, index) => allIds.indexOf(id) !== index,
    );
    expect(allIds.length).toBeGreaterThanOrEqual(11 * 11 * 2);

    // BUG(4.0): Concatenating instance and slide numbers generates duplicate IDs — remove test.fail() when fixed
    test.fail();
    expect(duplicates).toEqual([]);
  });

  test("every slide has an existing aria-describedby target at init", async ({
    page,
  }) => {
    const references = await page
      .locator('.slick-slide[role="tabpanel"]')
      .evaluateAll((slides) =>
        slides.map((slide) => {
          const id = slide.getAttribute("aria-describedby");
          return Boolean(id && document.getElementById(id));
        }),
      );
    expect(references).toHaveLength(11 * 11);

    // BUG(4.0): Slide descriptions are initialized before the dot IDs exist — remove test.fail() when fixed
    test.fail();
    expect(references.filter(Boolean)).toHaveLength(references.length);
  });
});

test("07 an author-supplied negative tabindex survives init and navigation", async ({
  page,
}) => {
  await page.goto(fixture);
  await page
    .locator("#carousel > div")
    .first()
    .evaluate((slide) => {
      slide.insertAdjacentHTML(
        "beforeend",
        '<a id="local-link" href="#outside" tabindex="-1">Details</a>',
      );
    });
  const id = await mount(page, root, { ...instant, infinite: false });
  const link = page.locator("#local-link");
  const afterInit = await link.getAttribute("tabindex");
  await next(page, id);
  await goTo(page, id, 0);
  const afterReturning = await link.getAttribute("tabindex");

  // BUG(4.0): Active slide setup overwrites author-supplied tabindex — remove test.fail() when fixed
  test.fail();
  expect({ afterInit, afterReturning }).toEqual({
    afterInit: "-1",
    afterReturning: "-1",
  });
});

test("08 replacing an external arrow releases its listener and Slick attributes", async ({
  page,
}) => {
  await page.goto(fixture);
  await page.locator("#outside").evaluate((outside) => {
    outside.insertAdjacentHTML(
      "afterend",
      '<button id="previous">Back</button><button id="old-next" class="custom">Old next</button><button id="new-next">New next</button>',
    );
  });
  const id = await mount(page, root, {
    ...instant,
    infinite: false,
    prevArrow: { element: "#previous" },
    nextArrow: { element: "#old-next" },
  });
  const old = page.locator("#old-next");
  await expect(old).toHaveClass(/slick-arrow/);
  await setOption(page, id, "nextArrow", { element: "#new-next" }, true);
  await old.click();
  const afterOldClick = await current(page, id);
  const oldState = await old.evaluate((button) => ({
    classes: Array.from(button.classList),
    ariaDisabled: button.getAttribute("aria-disabled"),
    ariaHidden: button.getAttribute("aria-hidden"),
    tabindex: button.getAttribute("tabindex"),
  }));
  await goTo(page, id, 0);
  await page.locator("#new-next").click();
  expect(await current(page, id)).toBe(1);

  // BUG(4.0): Replacing an external arrow leaves the previously bound button active — remove test.fail() when fixed
  test.fail();
  expect({ afterOldClick, oldState }).toEqual({
    afterOldClick: 0,
    oldState: {
      classes: ["custom"],
      ariaDisabled: null,
      ariaHidden: null,
      tabindex: null,
    },
  });
});

test("09 destroyed instances ignore slide and option mutators", async ({
  page,
}) => {
  await page.goto(fixture);
  const id = await mount(page, root, instant);
  await recordEvents(page, id, [
    "init",
    "reInit",
    "setPosition",
    "beforeChange",
    "afterChange",
    "breakpoint",
    "destroy",
    "unslick",
    "swipe",
    "edge",
    "lazyLoaded",
    "lazyLoadError",
    "allImagesLoaded",
  ]);
  const carousel = page.locator(root);
  const markup = () => carousel.evaluate((element) => element.outerHTML);
  await destroy(page, id);
  const restored = await markup();
  const before = await readEvents(page, id);
  expect(before).toEqual([{ name: "destroy" }]);
  expect(restored).not.toMatch(/aria-hidden|slick-/);
  await addSlide(page, id, "<div>x</div>");
  const afterAdd = await markup();
  await setOption(page, id, "dots", true, true);
  const afterSetOption = await markup();
  await filterSlides(page, id, ":not(.excluded)");
  const afterFilter = await markup();
  const events = await readEvents(page, id);

  // BUG(4.0): Mutating a destroyed instance still rebuilds parts of the carousel — remove test.fail() when fixed
  test.fail();
  expect({ afterAdd, afterSetOption, afterFilter, events }).toEqual({
    afterAdd: restored,
    afterSetOption: restored,
    afterFilter: restored,
    events: before,
  });
});

test("10 images in added slides have native dragstart canceled", async ({
  page,
}) => {
  await page.goto(fixture);
  await page
    .locator("#carousel > div")
    .first()
    .evaluate((slide) => {
      slide.insertAdjacentHTML("beforeend", '<img id="original-image" alt="">');
    });
  const id = await mount(page, root, { ...instant, infinite: false });
  const dragPrevented = (selector: string) =>
    page.locator(selector).evaluate((image) => {
      const event = new DragEvent("dragstart", {
        bubbles: true,
        cancelable: true,
      });
      image.dispatchEvent(event);
      return event.defaultPrevented;
    });
  expect(await dragPrevented("#original-image")).toBe(true);
  await addSlide(
    page,
    id,
    '<div class="panel"><img id="added-image" alt=""></div>',
  );
  const addedDragPrevented = await dragPrevented("#added-image");

  // BUG(4.0): Added slides miss the native dragstart guard — remove test.fail() when fixed
  test.fail();
  expect(addedDragPrevented).toBe(true);
});

async function nestedCarousels(
  page: Page,
  innerSlidesToShow: number,
  focusOnSelect: boolean,
) {
  await page.goto(fixture);
  await page
    .locator("#carousel > div")
    .first()
    .evaluate((slide) => {
      slide.innerHTML =
        '<div id="inner"><div class="panel">One</div><div class="panel">Two</div><div class="panel">Three</div></div>';
    });
  const settings = {
    ...instant,
    infinite: false,
    arrows: false,
    focusOnSelect,
  };
  const outer = await mount(page, root, settings);
  const inner = await mount(page, "#inner", {
    ...settings,
    slidesToShow: innerSlidesToShow,
  });
  return { outer, inner };
}

test("11 dragging the inner carousel leaves its parent on the same slide", async ({
  page,
}) => {
  const { outer, inner } = await nestedCarousels(page, 1, false);
  await dragMouse(page, page.locator("#inner > .slick-list"), -180);
  expect(await current(page, inner)).toBe(1);
  const outerIndex = await current(page, outer);

  // BUG(4.0): Inner drag events also navigate the outer carousel — remove test.fail() when fixed
  test.fail();
  expect(outerIndex).toBe(0);
});

test("12 selecting an inner slide leaves the outer carousel on the same slide", async ({
  page,
}) => {
  const { outer, inner } = await nestedCarousels(page, 2, true);
  await page.locator('#inner .slick-slide[data-slick-index="1"]').click();
  expect(await current(page, inner)).toBe(1);
  const outerIndex = await current(page, outer);

  // BUG(4.0): Outer focusOnSelect interprets the nested slide index as its own — remove test.fail() when fixed
  test.fail();
  expect(outerIndex).toBe(0);
});

test("13 an undefined slidesToShow uses the default one-slide layout", async ({
  page,
}) => {
  await page.goto(fixture);
  await mount(page, root, {
    ...instant,
    slidesToShow: undefined,
    infinite: false,
  });
  const widths = await slideWidths(page, root);
  const listWidth = await page
    .locator(listSelector)
    .evaluate((list) => list.clientWidth);
  const active = await activeIndexes(page, root);
  expect(widths).toHaveLength(3);
  expect(listWidth).toBeGreaterThan(0);

  // BUG(4.0): Explicit undefined overrides the default slidesToShow — remove test.fail() when fixed
  test.fail();
  expect({ widths, active }).toEqual({
    widths: [listWidth, listWidth, listWidth],
    active: [0],
  });
});

test("14 data-slick cannot set inherited option values", async ({ page }) => {
  await page.goto(fixture);
  await page.locator(root).evaluate((carousel) => {
    carousel.setAttribute("data-slick", '{"__proto__":{"polluted":true}}');
  });
  const id = await mount(page, root, instant);
  const polluted = await getOption(page, id, "polluted");

  // BUG(4.0): data-slick can override the options object's prototype — remove test.fail() when fixed
  test.fail();
  expect(polluted).toBeUndefined();
});

test("15 replacing responsive settings discards the old breakpoints", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 600 });
  await page.goto(fixture);
  const id = await mount(page, root, {
    ...instant,
    responsive: [{ breakpoint: 10_000, settings: { slidesToShow: 3 } }],
  });
  expect(await getOption(page, id, "slidesToShow")).toBe(3);
  await setOption(
    page,
    id,
    "responsive",
    [{ breakpoint: 1000, settings: { slidesToShow: 2 } }],
    true,
  );
  const slidesToShow = await getOption(page, id, "slidesToShow");

  // BUG(4.0): Updating responsive settings retains obsolete breakpoints — remove test.fail() when fixed
  test.fail();
  expect(slidesToShow).toBe(1);
});

test("16 disabled autoplay creates no live interval after a slide add or hover", async ({
  page,
}) => {
  const readCounts = await listenerCounts(page);
  await page.goto(fixture);
  const baseline = (await readCounts(root)).timers.intervals;
  const id = await mount(page, root, { ...instant, autoplay: false });
  expect((await readCounts()).timers.intervals).toBe(baseline);
  await addSlide(page, id, '<div class="panel">D</div>');
  const afterAdd = (await readCounts()).timers.intervals;
  await page.locator(listSelector).hover();
  await page.locator("#outside").hover();
  const afterHover = (await readCounts()).timers.intervals;

  // BUG(4.0): Reinit and hover exit create autoplay intervals while autoplay is off — remove test.fail() when fixed
  test.fail();
  expect({ afterAdd, afterHover }).toEqual({
    afterAdd: baseline,
    afterHover: baseline,
  });
});

test("17 a rejected non-infinite move leaves its linked carousel in place", async ({
  page,
}) => {
  await page.goto(fixture);
  const main = await mount(page, root, {
    ...instant,
    asNavFor: "#thumbs",
    infinite: false,
  });
  const thumbs = await mount(
    page,
    '<div id="thumbs" class="carousel"><div>A</div><div>B</div><div>C</div></div>',
    { ...instant, asNavFor: root, infinite: true },
  );
  await goTo(page, main, 2);
  expect(await current(page, main)).toBe(2);
  expect(await current(page, thumbs)).toBe(2);
  await next(page, main);
  expect(await current(page, main)).toBe(2);
  const linkedIndex = await current(page, thumbs);

  // BUG(4.0): asNavFor forwards a move before the originating carousel rejects it — remove test.fail() when fixed
  test.fail();
  expect(linkedIndex).toBe(2);
});

test("18 the first completion does not terminate a superseding CSS transition", async ({
  page,
}) => {
  await pauseClock(page);
  await page.goto(fixture);
  const id = await mount(page, root, {
    rows: 0,
    speed: 300,
    cssEase: "linear",
    waitForAnimate: false,
    infinite: false,
  });
  await recordEvents(page, id, ["afterChange"]);
  const track = page.locator("#carousel > .slick-list > .slick-track");
  await trackOffset(page, root);
  await next(page, id);
  await trackOffset(page, root);
  await page.clock.runFor(60);
  await next(page, id);
  expect(await current(page, id)).toBe(2);
  expect(await track.evaluate((element) => element.style.transition)).toContain(
    "300ms",
  );
  // The fake clock controls Slick's timers. Hold the browser's CSS timing
  // separately so wall-clock scheduling cannot finish the second transition.
  await track.evaluate((element) => {
    for (const animation of element.getAnimations()) {
      animation.pause();
      animation.currentTime = 250;
    }
  });

  await page.clock.runFor(250);
  const midway = {
    transition: await track.evaluate((element) => element.style.transition),
    offset: await trackOffset(page, root),
  };
  expect(await readEvents(page, id)).toEqual([
    { name: "afterChange", currentSlide: 1 },
  ]);
  await track.evaluate((element) => {
    for (const animation of element.getAnimations()) animation.play();
  });
  await page.clock.runFor(50);
  expect(await readEvents(page, id)).toEqual([
    { name: "afterChange", currentSlide: 1 },
    { name: "afterChange", currentSlide: 2 },
  ]);
  const finalOffset = -1200;
  await expect.poll(() => trackOffset(page, root)).toBeCloseTo(finalOffset);

  // BUG(4.0): The first completion clears the second transition and snaps the track — remove test.fail() when fixed
  test.fail();
  expect({
    transitionActive: midway.transition !== "",
    stillMoving: Math.abs(midway.offset - finalOffset) > 1,
  }).toEqual({ transitionActive: true, stillMoving: true });
});

for (const status of [200, 404]) {
  test(`19 destroying during a pending lazy request suppresses its ${status} event`, async ({
    page,
  }) => {
    await page.goto(fixture);
    const imagePath = "/pending-image.png";
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**${imagePath}`, async (route) => {
      await gate;
      await route.fulfill({
        status,
        contentType: "image/png",
        body: status === 200 ? tinyPng : undefined,
      });
    });
    const request = page.waitForRequest(`**${imagePath}`);
    const id = await mount(
      page,
      `<div class="carousel"><div><img data-lazy="${imagePath}" alt=""></div><div>B</div></div>`,
      { ...instant, infinite: false, lazyLoad: "ondemand" },
      { entry: "full", events: ["lazyLoaded", "lazyLoadError"] },
    );
    const pending = await request;
    try {
      await destroy(page, id);
    } finally {
      release();
    }
    // The response can finish or be canceled by teardown. Allow time for the
    // success fade callback that would otherwise emit after network settlement.
    const response = await pending.response();
    await response?.finished();
    await page.evaluate(
      () => new Promise<void>((resolve) => setTimeout(resolve, 350)),
    );
    const events = await readEvents(page, id);

    // BUG(4.0): A pending lazy loader still emits after its carousel is destroyed — remove test.fail() when fixed
    test.fail();
    expect(events).toEqual([]);
  });
}

test("19 a breakpoint refresh makes only one request per pending lazy image URL", async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 1100, height: 600 });
  await page.goto(fixture);
  const paths = ["/refresh-image-a.png", "/refresh-image-b.png"];
  const hits: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/refresh-image-*.png", async (route) => {
    hits.push(new URL(route.request().url()).pathname);
    await gate;
    await route.fulfill({ contentType: "image/png", body: tinyPng });
  });
  const request = page.waitForRequest(`**${paths[0]}`);
  const id = await mount(
    page,
    `<div id="lazy-refresh" class="carousel">${paths.map((path) => `<div><img data-lazy="${path}" alt=""></div>`).join("")}</div>`,
    {
      ...instant,
      infinite: false,
      lazyLoad: "progressive",
      responsive: [{ breakpoint: 900, settings: { slidesToShow: 2 } }],
    },
    { entry: "full", events: ["breakpoint"] },
  );
  try {
    await request;
    await page.setViewportSize({ width: 700, height: 600 });
    await expect
      .poll(() => readEvents(page, id))
      .toEqual([{ name: "breakpoint", breakpoint: 900 }]);
  } finally {
    release();
  }
  await expect(page.locator("#lazy-refresh img[data-lazy]")).toHaveCount(0);
  await page
    .locator("#lazy-refresh img")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
    );
  const counts = paths.map((path) => hits.filter((hit) => hit === path).length);

  // BUG(4.0): Chromium re-requests URLs when progressive loading sets the displayed image — remove test.fail() when fixed
  test.fail(browserName === "chromium");
  expect(counts).toEqual([1, 1]);
});

test("20 focusOnChange autoplay does not scroll to an offscreen carousel", async ({
  page,
}) => {
  await pauseClock(page);
  await page.goto(fixture);
  await page.locator("#outside").evaluate((outside) => {
    outside.insertAdjacentHTML(
      "afterend",
      '<div style="height: 2400px"></div>',
    );
  });
  const id = await mount(page, root, {
    ...instant,
    focusOnChange: true,
    autoplay: true,
    autoplaySpeed: 200,
  });
  const before = await page.evaluate(() => {
    window.scrollTo(0, 1000);
    return window.scrollY;
  });
  expect(before).toBe(1000);
  await page.clock.runFor(200);
  expect(await current(page, id)).toBe(1);
  const after = await page.evaluate(() => window.scrollY);

  // BUG(4.0): Autoplay focuses the next slide and scrolls the page — remove test.fail() when fixed
  test.fail();
  expect(after).toBe(before);
});

test("21 Alt and Ctrl with ArrowRight do not navigate", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, root, instant);
  const list = page.locator(listSelector);
  await list.evaluate((element) => element.setAttribute("tabindex", "0"));
  await list.focus();
  await expect(list).toBeFocused();
  await page.keyboard.press("Alt+ArrowRight");
  const afterAlt = await current(page, id);
  await page.keyboard.press("Control+ArrowRight");
  const afterCtrl = await current(page, id);

  // BUG(4.0): Keyboard navigation handles arrow keys with Alt or Ctrl held — remove test.fail() when fixed
  test.fail();
  expect({ afterAlt, afterCtrl }).toEqual({ afterAlt: 0, afterCtrl: 0 });
});

test("22 reduced motion completes navigation in the same tick without a transition", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await pauseClock(page);
  await page.goto(fixture);
  const id = await mount(page, root, { rows: 0, speed: 300 });
  await recordEvents(page, id, ["afterChange"]);
  await next(page, id);
  const transition = await page
    .locator("#carousel .slick-track")
    .evaluate((track) => track.style.transition);
  const sameTick = await readEvents(page, id);
  const completion = [{ name: "afterChange", currentSlide: 1 }];
  await page.clock.runFor(300);
  expect(await readEvents(page, id)).toEqual(completion);

  // BUG(4.0): Navigation still animates when reduced motion is requested — remove test.fail() when fixed
  test.fail();
  expect({ transition, sameTick }).toEqual({
    transition: "",
    sameTick: completion,
  });
});

test("23 only hidden slides are inert before and after navigation", async ({
  page,
}) => {
  await page.goto(fixture);
  const id = await mount(page, root, { ...instant, infinite: false });
  const inert = () =>
    page
      .locator(originalSlides)
      .evaluateAll((slides) =>
        slides.map((slide) => slide.hasAttribute("inert")),
      );
  const before = await inert();
  await next(page, id);
  const after = await inert();

  // BUG(4.0): Hidden slides have no inert attribute — remove test.fail() when fixed
  test.fail();
  expect({ before, after }).toEqual({
    before: [false, true, true],
    after: [true, false, true],
  });
});

test("24 the list only has the dragging class while a mouse drag is held", async ({
  page,
}) => {
  await page.goto(fixture);
  const id = await mount(page, root, instant);
  const list = page.locator(listSelector);
  const dragging = () =>
    list.evaluate((element) => element.classList.contains("dragging"));
  const before = await dragging();
  let during = false;
  await dragMouse(page, list, -170, async () => {
    during = await dragging();
  });
  const after = await dragging();
  expect(await current(page, id)).toBe(1);

  // BUG(4.0): The list never gets the dragging class during a drag — remove test.fail() when fixed
  test.fail();
  expect({ before, during, after }).toEqual({
    before: false,
    during: true,
    after: false,
  });
});
