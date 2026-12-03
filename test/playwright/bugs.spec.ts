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
      await expect(page.locator(originalSlides)).toHaveText(["A", "C"]);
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

    expect(restored).toEqual(
      ["A", "B", "C"].map((text) => ({ text, sameNode: true })),
    );
  });
}

test("01 repeated filters and both rebuild methods retain the full slide set", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, root, { ...instant, infinite: false });
  await page.locator(root).evaluate(async (element) => {
    const path = "/dist/modern-slick.js";
    const { default: Slick }: typeof import("../../dist/modern-slick.js") = await import(path);
    const slick = Slick.getInstance(element)!;
    slick.filterSlides((_index, slide) => slide.textContent !== "B");
    slick.filterSlides((_index, slide) => slide.textContent !== "A");
  });
  await expect(page.locator(originalSlides)).toHaveText(["B", "C"]);

  await setOption(page, id, "dots", true, true);
  await expect(page.locator(originalSlides)).toHaveText(["B", "C"]);
  await page.locator(root).evaluate(async (element) => {
    const path = "/dist/modern-slick.js";
    const { default: Slick }: typeof import("../../dist/modern-slick.js") = await import(path);
    const slick = Slick.getInstance(element)!;
    slick.refresh();
  });
  await expect(page.locator(originalSlides)).toHaveText(["B", "C"]);
  await page.locator(root).evaluate(async (element) => {
    const path = "/dist/modern-slick.js";
    const { default: Slick }: typeof import("../../dist/modern-slick.js") = await import(path);
    const slick = Slick.getInstance(element)!;
    slick.unfilterSlides();
    slick.unfilterSlides();
  });
  await expect(page.locator(originalSlides)).toHaveText(["A", "B", "C"]);
});

test("01 removing a visible slide retains the hidden original and the order of additions", async ({ page }) => {
  await page.goto(fixture);
  const restored = await page.locator(root).evaluate(async (element) => {
    const path = "/dist/modern-slick.js";
    const { default: Slick }: typeof import("../../dist/modern-slick.js") = await import(path);
    const [a, b] = Array.from(element.children);
    const slick = new Slick(element, { rows: 0, speed: 0, infinite: false });
    slick.filterSlides((_index, slide) => slide !== b);
    slick.removeSlide(1);
    const added = document.createElement("div");
    added.textContent = "D";
    slick.addSlide(added, 0, false);
    slick.destroy();
    return Array.from(element.children).every((node, i) => node === [a, added, b][i])
      ? Array.from(element.children, (node) => node.textContent)
      : [];
  });
  expect(restored).toEqual(["A", "D", "B"]);
});

test("01 filtering grid sections preserves the original nodes, order and styles on destroy", async ({ page }) => {
  await page.goto(fixture);
  const result = await page.locator(root).evaluate(async (element) => {
    const path = "/dist/modern-slick.js";
    const { default: Slick }: typeof import("../../dist/modern-slick.js") = await import(path);
    element.firstElementChild!.setAttribute("style", "color: red");
    element.children[1].setAttribute("style", "");
    const original = Array.from(element.children);
    const markup = element.innerHTML;
    const slick = new Slick(element, { rows: 2, speed: 0, infinite: false });
    slick.filterSlides([slick.slides[1]]);
    slick.refresh();
    const filtered = slick.slides.map((slide) => slide.textContent);
    slick.destroy();
    return {
      filtered,
      sameNodes: original.every((node, i) => node === element.children[i]),
      sameMarkup: element.innerHTML === markup,
    };
  });
  expect(result).toEqual({ filtered: ["C"], sameNodes: true, sameMarkup: true });
});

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

  expect({ initialized, listCount, registered, retryIndex }).toEqual({
    initialized: false,
    listCount: 0,
    registered: false,
    retryIndex: 0,
  });
});

test("02 navigation requested from setPosition runs in order after init", async ({ page }) => {
  await page.goto(fixture);
  const events = await page.locator(root).evaluate(async (element) => {
    const path = "/dist/modern-slick.js";
    const { default: Slick }: typeof import("../../dist/modern-slick.js") = await import(path);
    const events: string[] = [];
    element.addEventListener("setPosition", (event) => {
      const [slick] = (event as CustomEvent<[InstanceType<typeof Slick>]>).detail;
      slick.next();
      slick.slickNext();
      events.push(`setPosition:${slick.getCurrent()}`);
    }, { once: true });
    element.addEventListener("init", () => events.push("init"));
    element.addEventListener("afterChange", (event) => {
      events.push(`afterChange:${(event as CustomEvent).detail[1]}`);
    });
    new Slick(element, { rows: 0, speed: 0, infinite: false });
    return events;
  });
  expect(events).toEqual(["setPosition:0", "init", "afterChange:1", "afterChange:2"]);
});

test("02 destroying from setPosition aborts setup and releases registration", async ({ page }) => {
  await page.goto(fixture);
  const result = await page.locator(root).evaluate(async (element) => {
    const path = "/dist/modern-slick.js";
    const { default: Slick }: typeof import("../../dist/modern-slick.js") = await import(path);
    const before = element.outerHTML;
    const original = Array.from(element.childNodes);
    const events: string[] = [];
    element.addEventListener("setPosition", (event) => {
      const [slick] = (event as CustomEvent<[InstanceType<typeof Slick>]>).detail;
      slick.next();
      slick.destroy();
    }, { once: true });
    for (const name of ["init", "beforeChange", "afterChange", "destroy"]) {
      element.addEventListener(name, () => events.push(name));
    }
    const slick = new Slick(element, { rows: 2, rtl: true, autoplay: true });
    return {
      sameMarkup: element.outerHTML === before,
      sameNodes: original.every((node, i) => node === element.childNodes[i]),
      registered: !!Slick.getInstance(element) || "slick" in element,
      destroyed: slick.unslicked,
      events,
    };
  });
  expect(result).toEqual({
    sameMarkup: true, sameNodes: true, registered: false, destroyed: true, events: ["destroy"],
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

  expect(
    widths.every((width) => Math.abs(width - 300) <= 1),
    `Widths: ${widths}`,
  ).toBe(true);
});

test("03 RTL variable-width alignment uses fractional border boxes under a transform", async ({ page }) => {
  await page.goto(fixture);
  await page.locator(root).evaluate((carousel) => {
    (carousel as HTMLElement).style.transform = "scale(0.5)";
    for (const [index, panel] of Array.from(carousel.children).entries()) {
      (panel as HTMLElement).style.cssText =
        `box-sizing: content-box; width: ${150.5 + 13.25 * index}px; padding: 0 7px; border: 2px solid`;
    }
  });
  const id = await mount(page, root, { ...instant, rtl: true, variableWidth: true });
  const alignment = () => page.locator(listSelector).evaluate((list) => {
    const slide = list.querySelector(".slick-current")!;
    const box = slide.getBoundingClientRect();
    return { width: box.width, rightGap: box.right - list.getBoundingClientRect().right };
  });
  for (const [index, layoutWidth] of [168.5, 181.75].entries()) {
    expect(await current(page, id)).toBe(index);
    const { width, rightGap } = await alignment();
    expect(width).toBeCloseTo(layoutWidth / 2, 1);
    expect(Math.abs(rightGap)).toBeLessThan(1);
    if (index === 0) await next(page, id);
  }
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
  await expect(page.locator(listSelector)).toBeFocused();
  await expect(page.locator(listSelector)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("ArrowRight");
  const finalIndex = await current(page, id);

  expect(finalIndex).toBe(2);
});

test("05 hands focus to the new current slide when it has an authored tabindex", async ({ page }) => {
  await page.goto(fixture);
  await page.locator("#carousel > .panel").nth(1).evaluate((slide) => slide.setAttribute("tabindex", "-1"));
  const id = await mount(page, root, { ...instant, infinite: false });
  await page.locator(`${listSelector} .slick-current button`).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(`${listSelector} .slick-current`)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  expect(await current(page, id)).toBe(2);
  await expect(page.locator(listSelector)).toBeFocused();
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

    expect(references.filter(Boolean)).toHaveLength(references.length);
  });
});

test("06 custom paging references authored slide IDs through both rebuild paths", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 600 });
  await page.goto(fixture);
  const panels = page.locator("#carousel > .panel");
  await panels.first().evaluate((panel) => panel.setAttribute("id", "authored-slide"));
  const id = await mount(page, root, {
    ...instant,
    dots: true,
    infinite: false,
    customPaging: "button",
    responsive: [{ breakpoint: 900, settings: { slidesToShow: 2 } }],
  }, { events: ["breakpoint"] });
  const checkRelationships = async (count: number) => {
    const tabs = page.locator(root).getByRole("tab");
    await expect(tabs).toHaveCount(count);
    await expect(tabs.first()).toHaveText("Page 1");
    await expect(tabs.first()).toHaveAttribute("aria-controls", "authored-slide");
    const valid = await tabs.evaluateAll((tabs) => tabs.every((tab, index) => {
      const panel = document.getElementById(tab.getAttribute("aria-controls") ?? "");
      return tab.id.endsWith(`-${index}`) && /^slick-slide-control-\d+-\d+$/.test(tab.id) &&
        panel?.getAttribute("role") === "tabpanel" && panel.getAttribute("aria-describedby") === tab.id;
    }));
    expect(valid).toBe(true);
  };
  await checkRelationships(3);
  const panelId = await page.locator(originalSlides).nth(1).getAttribute("id");
  expect(panelId).toMatch(/^slick-slide-\d+-1$/);

  await addSlide(page, id, '<div class="panel">D</div>');
  await checkRelationships(4);
  await page.setViewportSize({ width: 700, height: 600 });
  await expect.poll(() => readEvents(page, id)).toEqual([{ name: "breakpoint", breakpoint: 900 }]);
  await checkRelationships(3);
  await expect(page.locator(originalSlides).nth(1)).toHaveAttribute("id", panelId!);

  await destroy(page, id);
  expect(await panels.evaluateAll((panels) => panels.map(panel => panel.getAttribute("id"))))
    .toEqual(["authored-slide", null, null, null]);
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
    style: button.getAttribute("style"),
    ariaDisabled: button.getAttribute("aria-disabled"),
    ariaHidden: button.getAttribute("aria-hidden"),
    tabindex: button.getAttribute("tabindex"),
  }));
  await goTo(page, id, 0);
  await page.locator("#new-next").click();
  expect(await current(page, id)).toBe(1);

  expect({ afterOldClick, oldState }).toEqual({
    afterOldClick: 0,
    oldState: {
      classes: ["custom"],
      style: null,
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

  expect(outerIndex).toBe(0);
});

test("12 selecting an inner slide leaves the outer carousel on the same slide", async ({
  page,
}) => {
  const { outer, inner } = await nestedCarousels(page, 2, true);
  await page.locator('#inner .slick-slide[data-slick-index="1"]').click();
  expect(await current(page, inner)).toBe(1);
  const outerIndex = await current(page, outer);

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

  expect(slidesToShow).toBe(1);
});

test("options changed during a breakpoint survive leaving it while overrides still win", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await page.goto(fixture);
  const id = await mount(page, root, {
    ...instant,
    slidesToScroll: 2,
    zIndex: 1,
    responsive: [{ breakpoint: 900, settings: { centerMode: true, slidesToShow: 2 } }],
  });
  expect(await getOption(page, id, "slidesToScroll")).toBe(1);

  await setOption(page, id, "slidesToShow", 3, false);
  await setOption(page, id, "arrows", false, true);
  expect(await getOption(page, id, "slidesToShow")).toBe(2);
  expect(await getOption(page, id, "arrows")).toBe(false);

  await page.setViewportSize({ width: 1100, height: 600 });
  await expect.poll(() => getOption(page, id, "slidesToShow")).toBe(3);
  expect(await getOption(page, id, "slidesToScroll")).toBe(2);
  expect(await getOption(page, id, "arrows")).toBe(false);
  await expect(page.locator(root).locator(".slick-arrow")).toHaveCount(0);

  await setOption(page, id, "fade", true, false);
  expect(await getOption(page, id, "zIndex")).toBe(3);
  await setOption(page, id, "fade", false, false);
  expect(await getOption(page, id, "zIndex")).toBe(1);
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

  expect({
    transitionActive: midway.transition !== "",
    stillMoving: Math.abs(midway.offset - finalOffset) > 1,
  }).toEqual({ transitionActive: true, stillMoving: true });
});

test("18 the latest CSS fade keeps running after an earlier completion", async ({ page }) => {
  await pauseClock(page);
  await page.goto(fixture);
  const id = await mount(page, root, {
    rows: 0, speed: 300, waitForAnimate: false, fade: true,
  });
  await recordEvents(page, id, ["afterChange"]);
  await next(page, id);
  await page.clock.runFor(64);
  await next(page, id);
  await page.clock.runFor(250);

  expect(await readEvents(page, id)).toEqual([{ name: "afterChange", currentSlide: 1 }]);
  const incoming = page.locator(originalSlides).nth(2);
  expect(await incoming.evaluate((slide) => slide.style.transition)).toContain("300ms");

  await page.clock.runFor(80);
  expect(await readEvents(page, id)).toEqual([
    { name: "afterChange", currentSlide: 1 },
    { name: "afterChange", currentSlide: 2 },
  ]);
  await expect(incoming).toHaveCSS("opacity", "1");
  await expect(page.locator(originalSlides).nth(1)).toHaveCSS("opacity", "0");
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
      { events: ["lazyLoaded", "lazyLoadError"] },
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

    expect(events).toEqual([]);
  });
}

test("19 a breakpoint refresh makes only one request per pending lazy image URL", async ({
  page,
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
    { events: ["breakpoint"] },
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
    document.querySelector<HTMLElement>("#outside")!.focus({ preventScroll: true });
    window.scrollTo(0, 1000);
    return window.scrollY;
  });
  expect(before).toBe(1000);
  await page.clock.runFor(200);
  expect(await current(page, id)).toBe(1);
  const after = await page.evaluate(() => window.scrollY);

  expect(after).toBe(before);
  await expect(page.locator("#outside")).toBeFocused();
  await goTo(page, id, 2);
  await expect(page.locator(`${listSelector} .slick-current`)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test("21 modified arrows and editable targets do not navigate", async ({ page }) => {
  await page.goto(fixture);
  const id = await mount(page, root, instant);
  const list = page.locator(listSelector);
  await list.focus();
  await expect(list).toBeFocused();
  for (const modifier of ["Alt", "Control", "Meta", "Shift"]) {
    await page.keyboard.press(`${modifier}+ArrowRight`);
    expect(await current(page, id)).toBe(0);
  }

  const slide = page.locator("#carousel .slick-current");
  await slide.evaluate((slide) => {
    slide.insertAdjacentHTML("beforeend", `
      <input><textarea></textarea><select><option>One</option></select>
      <div contenteditable><span tabindex="-1">Editable text</span></div>
    `);
  });
  for (const selector of ["input", "textarea", "select", "[contenteditable] span"]) {
    await slide.locator(selector).focus();
    await page.keyboard.press("ArrowRight");
    expect(await current(page, id)).toBe(0);
  }
  await list.focus();
  await list.dispatchEvent("keydown", { key: "ArrowRight", bubbles: true });
  expect(await current(page, id)).toBe(1);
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

  expect({ transition, sameTick }).toEqual({
    transition: "",
    sameTick: completion,
  });
});

for (const useCSS of [true, false]) {
  test(`22 a preference change settles ${useCSS ? "CSS" : "JS"} fade and adaptive height immediately`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await pauseClock(page);
    await page.goto(fixture);
    await page.locator("#carousel > .panel").nth(2).evaluate((panel) => {
      (panel as HTMLElement).style.height = "180.5px";
    });
    const id = await mount(page, root, {
      rows: 0, speed: 300, fade: true, adaptiveHeight: true, useCSS, waitForAnimate: false,
    });
    await recordEvents(page, id, ["afterChange"]);
    await next(page, id);
    expect(await readEvents(page, id)).toEqual([]);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await next(page, id);
    const completions = [1, 2].map(currentSlide => ({ name: "afterChange", currentSlide }));
    expect(await readEvents(page, id)).toEqual(completions);
    const list = page.locator(listSelector);
    await expect(list).toHaveCSS("height", "180.5px");
    expect(await page.locator(originalSlides).evaluateAll(slides => slides.map(slide => {
      return { opacity: getComputedStyle(slide).opacity, transition: slide.style.transition };
    }))).toEqual(["0", "0", "1"].map(opacity => ({ opacity, transition: "" })));
    await page.clock.runFor(600);
    expect(await readEvents(page, id)).toEqual(completions);
  });
}

test("22 respectReducedMotion can be disabled", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await pauseClock(page);
  await page.goto(fixture);
  const id = await mount(page, root, { rows: 0, speed: 300, respectReducedMotion: false });
  await recordEvents(page, id, ["afterChange"]);
  await next(page, id);
  expect(await readEvents(page, id)).toEqual([]);
  await page.clock.runFor(300);
  expect(await readEvents(page, id)).toEqual([{ name: "afterChange", currentSlide: 1 }]);
});

test("23 only visible originals keep authored tab order", async ({ page }) => {
  await page.goto(fixture);
  const content = [
    '<a href="#outside">Link</a>',
    '<area href="#outside" alt="Area">',
    '<button tabindex="2">Button</button>',
    '<input aria-label="Input">',
    '<select aria-label="Select"></select>',
    '<textarea aria-label="Textarea"></textarea>',
    '<iframe title="Frame"></iframe>',
    '<audio controls></audio>',
    '<video controls></video>',
    '<details><summary>Summary</summary></details>',
    '<span tabindex="-1">Tab index</span>',
    '<div contenteditable>Editable</div>',
  ].join("");
  const slides = page.locator("#carousel > .panel");
  const original = await slides.evaluateAll((panels, markup) => {
    for (const panel of panels) panel.innerHTML = markup;
    return panels.map((panel) => panel.innerHTML);
  }, content);
  const id = await mount(page, root, instant);
  const tabOrder = () => page.locator(originalSlides).evaluateAll((slides) =>
    slides.map((slide) => [...slide.children].map((element) =>
      (element.matches("details") ? element.firstElementChild! : element).getAttribute("tabindex"),
    )),
  );
  const authored = [null, null, "2", null, null, null, null, null, null, null, "-1", null];
  const excluded = authored.map(() => "-1");
  expect(await tabOrder()).toEqual([authored, excluded, excluded]);
  await next(page, id);
  expect(await tabOrder()).toEqual([excluded, authored, excluded]);
  const cloneTabOrder = await page.locator("#carousel .slick-cloned").evaluateAll((clones) =>
    clones.map((slide) => [...slide.children].map((element) =>
      (element.matches("details") ? element.firstElementChild! : element).getAttribute("tabindex"),
    )),
  );
  expect(cloneTabOrder.length).toBeGreaterThan(0);
  for (const tabOrder of cloneTabOrder) expect(tabOrder).toEqual(excluded);
  await expect(page.locator(originalSlides).nth(0)).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(originalSlides).nth(1)).toHaveAttribute("aria-hidden", "false");
  await destroy(page, id);
  expect(await slides.evaluateAll((panels) => panels.map((panel) => panel.innerHTML))).toEqual(original);
});

test("23 a link in a non-active center-mode peek remains clickable", async ({ page }) => {
  await page.goto(fixture);
  await page.locator("#carousel > .panel").nth(1).evaluate((panel) => {
    panel.innerHTML = '<a href="#outside" style="display: block">Peeking link</a>';
    panel.querySelector("a")!.addEventListener("click", (event) => {
      event.preventDefault();
      panel.setAttribute("data-link-clicked", "true");
    });
  });
  const id = await mount(page, root, {
    ...instant, centerMode: true, centerPadding: "100px", infinite: false, focusOnSelect: true,
  });
  const peek = page.locator(originalSlides).nth(1);
  const link = peek.locator("a");
  await expect(peek).toHaveAttribute("aria-hidden", "true");
  await expect(link).toHaveAttribute("tabindex", "-1");
  await link.click({ position: { x: 10, y: 8 } });
  await expect(peek).toHaveAttribute("data-link-clicked", "true");
  expect(await current(page, id)).toBe(1);
});

test("23 a hidden parent slide also suppresses a nested carousel's tab stops", async ({ page }) => {
  await page.goto(fixture);
  await page.locator("#carousel > .panel").nth(1).evaluate((panel) => {
    panel.innerHTML = '<div id="inner"><div><button>One</button></div><div><button tabindex="2">Two</button></div></div>';
  });
  const outer = await mount(page, root, { ...instant, infinite: false });
  const inner = await mount(page, "#inner", { ...instant, infinite: false, dots: true });
  const innerRoot = page.locator("#inner");
  const buttons = innerRoot.locator(".slick-slide button");
  const tabs = innerRoot.locator('.slick-dots [role="tab"]');
  const tabIndexes = () => innerRoot.locator("button").evaluateAll(buttons =>
    buttons.map(button => button.getAttribute("tabindex")),
  );
  expect(await tabIndexes()).toEqual(Array(6).fill("-1"));
  await next(page, inner);
  expect(await tabIndexes()).toEqual(Array(6).fill("-1"));

  await next(page, outer);
  await expect(buttons.nth(0)).toHaveAttribute("tabindex", "-1");
  await expect(buttons.nth(1)).toHaveAttribute("tabindex", "2");
  await expect(tabs.nth(1)).toHaveAttribute("tabindex", "0");
  await destroy(page, outer);
  await destroy(page, inner);
  expect(await tabIndexes()).toEqual([null, "2"]);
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

  expect({ before, during, after }).toEqual({
    before: false,
    during: true,
    after: false,
  });
});
