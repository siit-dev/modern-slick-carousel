import { expect, test, type Page } from "@playwright/test";
import {
  current, destroy, dragMouse, filterSlides, fixture, goTo, mount, next, pauseClock, prev,
  setOption, setPosition, unfilterSlides,
} from "./helpers";

const row = "#carousel > .slick-indicator";
const enabled = { rows: 0, speed: 0, scrollIndicator: true };
const slides = '<div id="carousel" class="carousel">' +
  '<div class="panel">Slide</div>'.repeat(8) + '</div>';

async function geometry(page: Page) {
  return page.locator(row).evaluate((element) => {
    const rail = element.querySelector(".slick-indicator-bar")!.getBoundingClientRect();
    const thumb = element.querySelector(".slick-indicator-thumb")!.getBoundingClientRect();
    return {
      width: Math.round(1000 * thumb.width / rail.width),
      left: Math.round(1000 * (thumb.left - rail.left) / rail.width),
    };
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto(fixture);
  await page.addStyleTag({ url: "/slick/slick-theme.css" });
  await page.locator("#carousel").evaluate((root, html) => { root.outerHTML = html; }, slides);
});

test("opt in, replace and remove the row without moving external controls", async ({ page }) => {
  const id = await mount(page, "#carousel", { rows: 0, speed: 0, dots: true });
  await expect(page.locator(row)).toHaveCount(0);
  await setOption(page, id, "scrollIndicator", true, true);
  await expect(page.locator(".slick-list + .slick-indicator")).toHaveCount(1);
  await expect(page.locator(row + " .slick-indicator-bar")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(row).getByRole("button")).toHaveCount(2);
  await page.locator(row).getByRole("button", { name: "Next" }).click();
  expect(await current(page, id)).toBe(1);
  await expect(page.locator(".slick-dots")).toHaveCount(1);
  await page.locator("#outside").evaluate(el => el.insertAdjacentHTML("afterend", '<div id="buttons"></div>'));
  await setOption(page, id, "appendArrows", "#buttons", true);
  await expect(page.locator("#buttons > .slick-arrow")).toHaveCount(2);
  await expect(page.locator(row + " .slick-arrow")).toHaveCount(0);
  await setOption(page, id, "appendArrows", null, true);
  await setOption(page, id, "prevArrow", "#outside", true);
  await expect(page.locator("body > #outside.slick-arrow")).toHaveCount(1);
  await expect(page.locator("#carousel > .slick-next")).toHaveCount(1);
  await setOption(page, id, "arrows", false, true);
  await expect(page.locator(row)).toHaveCount(1);
  await expect(page.locator(".slick-arrow")).toHaveCount(0);
  await setOption(page, id, "fade", true, true);
  await expect(page.locator(row)).toHaveCount(0);
  await setOption(page, id, "vertical", true, true);
  await setOption(page, id, "fade", false, true);
  await expect(page.locator(row)).toHaveCount(0);
  await setOption(page, id, "vertical", false, true);
  await expect(page.locator(row)).toHaveCount(1);
  await destroy(page, id);
  await expect(page.locator(row)).toHaveCount(0);
  await expect(page.locator("#carousel")).toHaveClass("carousel");
});

test("all arrow layouts share the row width and regular arrows stay centered on the list", async ({ page }) => {
  const id = await mount(page, "#carousel", {
    ...enabled, scrollIndicatorWidth: "var(--controls, 60%)", scrollIndicatorPosition: "above",
  });
  const controls = page.locator(row);
  await expect(controls).toHaveCSS("width", "360px");
  await page.locator("#carousel").evaluate(root => root.style.setProperty("--controls", "calc(100% - 80px)"));
  await expect(controls).toHaveCSS("width", "520px");
  await expect(page.locator(row + " + .slick-list")).toHaveCount(1);
  for (const [layout, order] of Object.entries({
    end: ["bar", "prev", "next"], start: ["prev", "next", "bar"],
    around: ["prev", "bar", "next"], regular: ["bar"],
  })) {
    if (layout !== "end") await setOption(page, id, "scrollIndicatorArrows", layout, true);
    expect(await controls.evaluate(el => Array.from(el.children, child => {
      if (child.classList.contains("slick-prev")) return "prev";
      if (child.classList.contains("slick-next")) return "next";
      return "bar";
    }))).toEqual(order);
  }
  for (const position of ["above", "below"]) {
    if (position === "below") await setOption(page, id, "scrollIndicatorPosition", position, true);
    const list = (await page.locator(".slick-list").boundingBox())!;
    const arrow = (await page.locator("#carousel > .slick-next").boundingBox())!;
    expect(arrow.y + arrow.height / 2).toBeCloseTo(list.y + list.height / 2, 0);
  }
});

test("finite partial groups, dragging and filtering use actual viewport positions", async ({ page }) => {
  const id = await mount(page, "#carousel", { ...enabled, infinite: false, slidesToShow: 3, slidesToScroll: 3 });
  expect(await geometry(page)).toEqual({ width: 375, left: 0 });
  await dragMouse(page, page.locator(".slick-list"), -100, async () => {
    expect((await geometry(page)).left).toBeCloseTo(63, -1);
  });
  expect((await geometry(page)).left).toBe(0);
  await next(page, id);
  expect((await geometry(page)).left).toBe(375);
  await next(page, id);
  expect((await geometry(page)).left).toBe(625);
  await filterSlides(page, id, ":nth-child(-n+2)");
  await expect(page.locator(row)).toHaveCount(0);
  await unfilterSlides(page, id);
  await expect(page.locator(row)).toHaveCount(1);
});

for (const rtl of [false, true]) {
  test(`loop copies follow both edges in ${rtl ? "RTL" : "LTR"}`, async ({ page }) => {
    const id = await mount(page, "#carousel", { ...enabled, slidesToShow: 4, rtl });
    expect(await geometry(page)).toEqual({ width: 500, left: rtl ? 500 : 0 });
    await prev(page, id);
    expect((await geometry(page)).left).toBe(rtl ? -375 : 875);
    const copy = await page.locator(row + " .slick-indicator-thumb").evaluate((thumb, rtl) => {
      const matrix = getComputedStyle(thumb, rtl ? "::after" : "::before").transform;
      return new DOMMatrix(matrix).m41 / thumb.parentElement!.clientWidth;
    }, rtl);
    expect(copy).toBeCloseTo(rtl ? 1 : -1);
    await next(page, id);
    expect((await geometry(page)).left).toBe(rtl ? 500 : 0);
  });

  test(`variable widths exclude the artificial track width and clones, rtl=${rtl}`, async ({ page }) => {
    await page.locator(".panel").evaluateAll(nodes => nodes.forEach((node, i) => {
      node.style.width = i % 2 ? "100px" : "200px";
    }));
    const id = await mount(page, "#carousel", { ...enabled, rtl, variableWidth: true });
    expect((await geometry(page)).width).toBe(500);
    await goTo(page, id, 2);
    expect((await geometry(page)).left).toBe(250);
    await setOption(page, id, "infinite", false, true);
    await goTo(page, id, 7);
    expect((await geometry(page)).left).toBe(rtl ? 0 : 500);
    await page.locator("#carousel").evaluate(el => el.style.width = "1220px");
    await setPosition(page, id);
    await expect(page.locator(row)).toBeHidden();
  });
}

test("CSS transitions cross the loop seam in the direction of travel, then reset", async ({ page }) => {
  const id = await mount(page, "#carousel", {
    ...enabled, speed: 250, slidesToShow: 2, initialSlide: 7, waitForAnimate: false,
  });
  // Capture the clone destination in the same task as the navigation. A
  // browser round trip can outlast the transition and see the reset instead.
  const destination = (direction: "prev" | "next") => page.evaluate(({ id, direction }) => {
    window.__slicks.get(id)!.instance[direction]();
    return document.querySelector<HTMLElement>(".slick-indicator-thumb")!.style.transform;
  }, { id, direction });
  expect(await destination("next")).toBe("translateX(400%)");
  await expect.poll(async () => (await geometry(page)).left).toBe(0);
  expect(await destination("prev")).toBe("translateX(-50%)");
  await prev(page, id);
  await expect.poll(async () => (await geometry(page)).left).toBe(750);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await next(page, id);
  expect((await geometry(page)).left).toBe(875);
});

for (const option of ["useCSS", "useTransform"] as const) {
  test(`${option} disabled follows intermediate track writes`, async ({ page }) => {
    await pauseClock(page);
    const id = await mount(page, "#carousel", { ...enabled, speed: 450, [option]: false });
    await next(page, id);
    await page.clock.runFor(200);
    const { progress, shown } = await page.evaluate(() => {
      const bar = document.querySelector(".slick-indicator-bar")!.getBoundingClientRect();
      const thumb = document.querySelector(".slick-indicator-thumb")!.getBoundingClientRect();
      const list = document.querySelector(".slick-list")!.getBoundingClientRect();
      const first = document.querySelector('[data-slick-index="0"]')!.getBoundingClientRect();
      const progress = (list.left - first.left) / list.width;
      const shown = (thumb.left - bar.left) * 8 / bar.width;
      return { progress, shown };
    });
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThan(1);
    expect(shown).toBeCloseTo(progress, 2);
    await page.clock.runFor(300);
    expect((await geometry(page)).left).toBe(125);
  });
}

test("breakpoints change one setting, suspend, and restore one centered row", async ({ page }) => {
  const id = await mount(page, "#carousel", {
    ...enabled, centerMode: true, centerPadding: "50px", slidesToShow: 2,
    scrollIndicatorWidth: "60%", scrollIndicatorArrows: "around", reslick: true,
    responsive: [
      { breakpoint: 900, settings: { scrollIndicatorWidth: "100%" } },
      { breakpoint: 700, settings: "unslick" },
    ],
  });
  const controls = page.locator(row);
  expect(await geometry(page)).toEqual({ width: 300, left: 0 });
  await expect(controls).toHaveCSS("width", "360px");
  await page.setViewportSize({ width: 800, height: 600 });
  await expect(controls).toHaveCSS("width", "600px");
  await expect(controls.locator(".slick-prev + .slick-indicator-bar + .slick-next")).toHaveCount(1);
  await page.setViewportSize({ width: 650, height: 600 });
  await expect(controls).toHaveCount(0);
  await page.setViewportSize({ width: 1000, height: 600 });
  await expect(controls).toHaveCount(1);
  await expect(controls).toHaveCSS("width", "360px");
  await destroy(page, id);
});

for (const position of ["above", "below"] as const) {
  for (const fits of [false, true]) {
    test(`reserved space ${position} survives delayed activation, fits=${fits}`, async ({ page, browserName }) => {
      // Hold the slide area steady so the measurement isolates the controls.
      await page.addStyleTag({ content: `
        #carousel { --slick-indicator-height: 36px; --slick-indicator-gap: 12px; }
        #carousel:not(.slick-initialized) > .panel:not(:first-child) { display:none; }
      ` });
      const result = await page.evaluate(async ({ position, fits }) => {
        const el = document.createElement("slick-carousel");
        el.className = "carousel slick-reserve-indicator-" + position;
        el.id = "carousel";
        el.setAttribute("loading", "lazy");
        el.setAttribute("options", JSON.stringify({
          rows: 0, scrollIndicator: true, scrollIndicatorPosition: position, slidesToShow: fits ? 2 : 1,
        }));
        el.innerHTML = '<div class="panel">A</div><div class="panel">B</div>';
        document.querySelector("#carousel")!.replaceWith(el);
        const first = el.firstElementChild!;
        const below = document.querySelector("#outside")!;
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const measure = () => [first.getBoundingClientRect().top, below.getBoundingClientRect().top, el.clientHeight];
        await frame();
        await frame();
        const before = measure();
        const shifts: number[] = [];
        const record = (entries: PerformanceEntry[]) => {
          for (const entry of entries) shifts.push((entry as PerformanceEntry & { value: number }).value);
        };
        const observer = new PerformanceObserver(list => record(list.getEntries()));
        const supported = PerformanceObserver.supportedEntryTypes.includes("layout-shift");
        if (supported) observer.observe({ type: "layout-shift" });
        const entry = "/dist/element.js";
        (await import(entry)).defineSlickElement();
        await (el as HTMLElement & { ready: Promise<unknown> }).ready;
        await frame();
        await frame();
        record(observer.takeRecords());
        observer.disconnect();
        return { before, after: measure(), supported, shifts };
      }, { position, fits });
      expect(result.before[2]).toBe(148);
      expect(result.after).toEqual(result.before);
      if (browserName === "chromium") expect(result.supported).toBe(true);
      expect(result.shifts).toEqual([]);
      await expect(page.locator(row)).toHaveCount(fits ? 0 : 1);
      if (fits) {
        await expect(page.locator("#carousel .slick-arrow")).toHaveCount(0);
        await page.locator("#carousel").evaluate((el, side) =>
          el.classList.remove("slick-reserve-indicator-" + side), position);
        await expect(page.locator("#carousel")).toHaveCSS("height", "100px");
      }
    });
  }
}
