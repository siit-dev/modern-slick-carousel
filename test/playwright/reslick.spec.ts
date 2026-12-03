import { expect, test, type Page } from "@playwright/test";
import {
  destroy,
  fixture,
  getOption,
  goTo,
  listenerCounts,
  mount,
  readEvents,
  setOption,
} from "./helpers";

const root = "#carousel";
const lifecycle = ["init", "reInit", "unslick", "breakpoint", "destroy"] as const;
const unslickBelow768 = {
  reslick: true,
  responsive: [{ breakpoint: 768, settings: "unslick" as const }],
};

declare global {
  interface Window {
    reslickLog?: string[];
    reslickAbort?: () => void;
  }
}

function state(page: Page, id: number) {
  return page.evaluate(async (id) => {
    const { instance } = window.__slicks.get(id)!;
    const path = "/dist/modern-slick.js";
    const Slick = (await import(path)).default;
    return {
      suspended: instance.suspended,
      destroyed: instance.destroyed,
      registered: Slick.getInstance(instance.element) === instance,
      currentSlide: instance.currentSlide,
      slideCount: instance.slideCount,
      scrollable: instance.scrollable,
    };
  }, id);
}

function markup(page: Page, selector = root) {
  return page.locator(selector).evaluate((element) => element.outerHTML);
}

async function eventNames(page: Page, id: number) {
  return (await readEvents(page, id)).map(({ name }) => name);
}

function suspended(page: Page, id: number) {
  return expect.poll(async () => (await state(page, id)).suspended);
}

test("reslick suspends inside an unslick breakpoint and builds again outside it", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  const resources = await listenerCounts(page);
  await page.goto(fixture);
  // Read the markup first: locator calls install Playwright's own listeners in the page.
  const original = await markup(page);
  const baseline = await resources(root);
  // Default rows: the grid wrappers are part of what a suspension takes down.
  const id = await mount(page, root, { speed: 0, ...unslickBelow768 }, { events: [...lifecycle] });
  await goTo(page, id, 2);
  expect(await eventNames(page, id)).toEqual(["init"]);

  await page.setViewportSize({ width: 500, height: 600 });
  await suspended(page, id).toBe(true);
  expect(await markup(page)).toBe(original);
  expect(await state(page, id)).toEqual({
    suspended: true,
    destroyed: false,
    registered: true,
    currentSlide: 2,
    slideCount: 3,
    scrollable: false,
  });
  expect((await readEvents(page, id)).slice(1)).toEqual([{ name: "unslick", breakpoint: 768 }]);
  const whileSuspended = await resources(root);
  // Only the window breakpoint listeners stay: no build listeners, timers or observers.
  expect(whileSuspended.listeners.descendants).toBe(baseline.listeners.descendants);
  expect(whileSuspended.timers.intervals).toBe(baseline.timers.intervals);
  expect(whileSuspended.observers).toEqual(baseline.observers);

  for (let round = 0; round < 2; round++) {
    await page.setViewportSize({ width: 900, height: 600 });
    await expect(page.locator(root)).toHaveClass(/slick-initialized/);
    expect(await state(page, id)).toMatchObject({ suspended: false, currentSlide: 2, scrollable: true });
    expect((await readEvents(page, id)).slice(-2)).toEqual([
      { name: "reInit" },
      { name: "breakpoint", breakpoint: null },
    ]);

    await page.setViewportSize({ width: 500, height: 600 });
    await suspended(page, id).toBe(true);
    expect(await markup(page)).toBe(original);
    expect(await resources(root)).toEqual(whileSuspended);
  }
  expect(await eventNames(page, id)).toEqual([
    "init", "unslick", "reInit", "breakpoint", "unslick", "reInit", "breakpoint", "unslick",
  ]);
});

test("reslick starts suspended without init and builds once a breakpoint allows it", async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 600 });
  await page.goto(fixture);
  const original = await markup(page);
  const id = await mount(page, root, {
    speed: 0,
    mobileFirst: true,
    reslick: true,
    responsive: [
      { breakpoint: 0, settings: "unslick" },
      { breakpoint: 1024, settings: {} },
    ],
  }, { events: [...lifecycle] });

  expect(await state(page, id)).toEqual({
    suspended: true,
    destroyed: false,
    registered: true,
    currentSlide: 0,
    slideCount: 3,
    scrollable: false,
  });
  expect(await markup(page)).toBe(original);
  expect(await readEvents(page, id)).toEqual([]);

  await page.setViewportSize({ width: 1100, height: 600 });
  await expect(page.locator(root)).toHaveClass(/slick-initialized/);
  expect(await readEvents(page, id)).toEqual([{ name: "init" }, { name: "breakpoint", breakpoint: 1024 }]);

  await page.setViewportSize({ width: 500, height: 600 });
  await suspended(page, id).toBe(true);
  await page.setViewportSize({ width: 1100, height: 600 });
  await expect(page.locator(root)).toHaveClass(/slick-initialized/);
  expect(await eventNames(page, id)).toEqual(["init", "breakpoint", "unslick", "reInit", "breakpoint"]);
});

test("reslick follows a container-only resize with respondTo slider", async ({ page }) => {
  await page.goto(fixture);
  await page.evaluate(() => {
    const box = document.createElement("div");
    box.id = "box";
    box.style.width = "600px";
    const carousel = document.querySelector("#carousel")!;
    carousel.before(box);
    box.append(carousel);
  });
  const id = await mount(page, root, {
    speed: 0,
    respondTo: "slider",
    reslick: true,
    responsive: [{ breakpoint: 400, settings: "unslick" }],
  }, { events: [...lifecycle] });
  const box = page.locator("#box");

  await box.evaluate((element) => { element.style.width = "300px"; });
  await suspended(page, id).toBe(true);
  await box.evaluate((element) => { element.style.width = "600px"; });
  await expect(page.locator(root)).toHaveClass(/slick-initialized/);
  expect(await eventNames(page, id)).toEqual(["init", "unslick", "reInit", "breakpoint"]);
});

test("destroying a suspended carousel releases everything without touching the DOM", async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 600 });
  const resources = await listenerCounts(page);
  await page.goto(fixture);
  // Read the markup first: locator calls install Playwright's own listeners in the page.
  const original = await markup(page);
  const baseline = await resources(root);
  // respondTo "min" keeps observing the root while suspended.
  const id = await mount(page, root, { ...unslickBelow768, respondTo: "min" }, { events: [...lifecycle] });
  expect(await state(page, id)).toMatchObject({ suspended: true });
  expect((await resources()).observers.resize).toBe(baseline.observers.resize + 1);

  await destroy(page, id);
  expect(await readEvents(page, id)).toEqual([{ name: "destroy" }]);
  expect(await state(page, id)).toMatchObject({ suspended: false, destroyed: true, registered: false });
  expect(await markup(page)).toBe(original);
  const after = await resources();
  // The root keeps the test's own event recorders.
  expect({ ...after.listeners, root: 0 }).toEqual({ ...baseline.listeners, root: 0 });
  expect(after.timers).toEqual(baseline.timers);
  expect(after.observers).toEqual(baseline.observers);
});

test("handlers survive a suspension and an aborted signal destroys a suspended carousel", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto(fixture);
  await page.evaluate(async () => {
    const path = "/dist/modern-slick.js";
    const Slick = (await import(path)).default;
    const log: string[] = [];
    const controller = new AbortController();
    const slick = new Slick("#carousel", {
      speed: 0,
      reslick: true,
      signal: controller.signal,
      responsive: [{ breakpoint: 768, settings: "unslick" }],
      on: {
        init: () => log.push("on:init"),
        reInit: () => log.push("on:reInit"),
        unslick: () => log.push("on:unslick"),
        destroy: () => log.push("on:destroy"),
      },
    });
    slick.on("reInit", () => log.push("subscription:reInit"));
    window.reslickLog = log;
    window.reslickAbort = () => controller.abort();
  });
  const carousel = page.locator(root);
  const isSuspended = () => page.evaluate(async () => {
    const path = "/dist/modern-slick.js";
    return (await import(path)).default.getInstance("#carousel")?.suspended;
  });

  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(isSuspended).toBe(true);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect(carousel).toHaveClass(/slick-initialized/);
  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(isSuspended).toBe(true);
  await page.evaluate(() => window.reslickAbort!());

  expect(await page.evaluate(() => window.reslickLog)).toEqual([
    "on:init", "on:unslick", "on:reInit", "subscription:reInit", "on:unslick", "on:destroy",
  ]);
  expect(await isSuspended()).toBeUndefined();
  // A destroyed carousel no longer watches its breakpoints.
  await page.setViewportSize({ width: 900, height: 600 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(carousel).not.toHaveClass(/slick-initialized/);
});

test("setOption on a suspended carousel builds it as soon as the options allow", async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 600 });
  await page.goto(fixture);
  const id = await mount(page, root, { speed: 0, ...unslickBelow768 }, { events: [...lifecycle] });
  expect(await state(page, id)).toMatchObject({ suspended: true });

  // Still inside the unslick breakpoint: the option is stored for the next build.
  await setOption(page, id, "slidesToShow", 2, false);
  expect(await state(page, id)).toMatchObject({ suspended: true });
  expect(await getOption(page, id, "slidesToShow")).toBe(2);

  const built = await page.evaluate((id) => {
    const slick = window.__slicks.get(id)!.instance;
    slick.setOption("responsive", null);
    return slick.element.classList.contains("slick-initialized");
  }, id);
  expect(built).toBe(true);
  expect(await state(page, id)).toMatchObject({ suspended: false, scrollable: true });
  await expect(page.locator(`${root} .slick-active:not(.slick-cloned)`)).toHaveCount(2);
  expect(await readEvents(page, id)).toEqual([{ name: "init" }, { name: "breakpoint", breakpoint: null }]);
});

for (const reslick of [true, false]) {
  test(`a new responsive list that makes the active breakpoint "unslick" ${reslick ? "suspends" : "destroys"}`, async ({ page }) => {
    await page.setViewportSize({ width: 500, height: 600 });
    await page.goto(fixture);
    const id = await mount(page, root, {
      speed: 0,
      reslick,
      responsive: [{ breakpoint: 768, settings: { slidesToShow: 2 } }],
    }, { events: [...lifecycle] });

    await setOption(page, id, "responsive", [{ breakpoint: 768, settings: "unslick" }], false);
    await expect(page.locator(root)).not.toHaveClass(/slick-initialized/);
    expect(await state(page, id)).toMatchObject({ suspended: reslick, destroyed: !reslick });
    expect((await readEvents(page, id)).slice(0, 2)).toEqual([
      { name: "init" },
      { name: "unslick", breakpoint: 768 },
    ]);
  });
}

test("navigation and slide changes are no-ops while suspended", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  const resources = await listenerCounts(page);
  await page.goto(fixture);
  // A long interval: autoplay must not move the carousel before it suspends.
  const id = await mount(page, root, { speed: 0, autoplay: true, autoplaySpeed: 60_000, ...unslickBelow768 }, {
    events: [...lifecycle, "beforeChange", "afterChange", "setPosition"],
  });
  await goTo(page, id, 1);
  await page.setViewportSize({ width: 500, height: 600 });
  await suspended(page, id).toBe(true);
  const before = await markup(page);
  const events = await readEvents(page, id);

  const chained = await page.evaluate((id) => {
    const slick = window.__slicks.get(id)!.instance;
    return slick.next().prev().goTo(2).setPosition().refresh()
      .addSlide('<div class="panel">D</div>').removeSlide(0)
      .filterSlides(".panel").unfilterSlides()
      .pause().play() === slick;
  }, id);
  expect(chained).toBe(true);
  expect(await markup(page)).toBe(before);
  expect(await readEvents(page, id)).toEqual(events);
  expect(await state(page, id)).toMatchObject({ suspended: true, currentSlide: 1 });
  // play() is remembered for the next build, but no autoplay timer runs meanwhile.
  expect((await resources()).timers.intervals).toBe(0);
  expect(await page.evaluate((id) => window.__slicks.get(id)!.instance.paused, id)).toBe(false);

  await page.setViewportSize({ width: 900, height: 600 });
  await expect(page.locator(root)).toHaveClass(/slick-initialized/);
  expect((await resources()).timers.intervals).toBe(1);
});

test("without reslick, an unslick breakpoint still destroys the carousel", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto(fixture);
  const id = await mount(page, root, {
    speed: 0,
    responsive: [{ breakpoint: 768, settings: "unslick" }],
  }, { events: [...lifecycle] });
  expect(await getOption(page, id, "reslick")).toBe(false);

  await page.setViewportSize({ width: 500, height: 600 });
  await expect(page.locator(root)).not.toHaveClass(/slick-initialized/);
  expect(await state(page, id)).toMatchObject({ suspended: false, destroyed: true, registered: false });
  expect(await eventNames(page, id)).toEqual(["init", "unslick", "destroy", "breakpoint"]);

  await page.setViewportSize({ width: 900, height: 600 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator(root)).not.toHaveClass(/slick-initialized/);
});

test("reslick is an instance setting: breakpoints can't change it, setOption can", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.goto(fixture);
  const id = await mount(page, root, {
    speed: 0,
    responsive: [
      { breakpoint: 1200, settings: { reslick: true } },
      { breakpoint: 768, settings: "unslick" },
    ],
  }, { events: [...lifecycle] });
  expect(await getOption(page, id, "reslick")).toBe(false);

  // A live option: no rebuild now, read when the unslick breakpoint is entered.
  await setOption(page, id, "reslick", true, false);
  expect(await eventNames(page, id)).toEqual(["init"]);
  await page.setViewportSize({ width: 500, height: 600 });
  await suspended(page, id).toBe(true);
  expect(await state(page, id)).toMatchObject({ destroyed: false, registered: true });
});

test("a suspended asNavFor partner follows the active carousel and resumes at its slide", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto(fixture);
  const main = await mount(page, root, { speed: 0, asNavFor: "#thumbs" });
  const thumbs = await mount(page, `
    <div id="thumbs" class="carousel">
      <div class="panel">1</div><div class="panel">2</div><div class="panel">3</div>
    </div>`, { speed: 0, asNavFor: root, ...unslickBelow768 });

  await page.setViewportSize({ width: 500, height: 600 });
  await suspended(page, thumbs).toBe(true);
  await goTo(page, main, 2);
  expect(await state(page, thumbs)).toMatchObject({ suspended: true, currentSlide: 2 });

  await page.setViewportSize({ width: 900, height: 600 });
  await expect(page.locator("#thumbs")).toHaveClass(/slick-initialized/);
  expect(await state(page, thumbs)).toMatchObject({ suspended: false, currentSlide: 2 });
  await expect(page.locator("#thumbs .slick-current")).toHaveAttribute("data-slick-index", "2");
});

for (const initialSlide of [undefined, 0]) {
  test(`a partner that was never built starts like a new carousel (initialSlide ${initialSlide ?? "unset"})`, async ({ page }) => {
    await page.setViewportSize({ width: 500, height: 600 });
    await page.goto(fixture);
    const main = await mount(page, root, { speed: 0, asNavFor: "#thumbs" });
    const thumbs = await mount(page, `
      <div id="thumbs" class="carousel">
        <div class="panel">1</div><div class="panel">2</div><div class="panel">3</div>
      </div>`, { speed: 0, asNavFor: root, initialSlide, ...unslickBelow768 });
    await goTo(page, main, 2);
    // Its getter keeps reporting where it will start, not the partner's moves.
    expect(await state(page, thumbs)).toMatchObject({ suspended: true, currentSlide: 0 });

    await page.setViewportSize({ width: 900, height: 600 });
    await expect(page.locator("#thumbs")).toHaveClass(/slick-initialized/);
    expect(await state(page, thumbs)).toMatchObject({ currentSlide: initialSlide ?? 2 });
  });
}

test("a resume lands on a slide the new slidesToScroll can reach", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 600 });
  await page.goto(fixture);
  const id = await mount(page, `
    <div id="six" class="carousel">
      ${[1, 2, 3, 4, 5, 6].map((n) => `<div class="panel">${n}</div>`).join("")}
    </div>`, {
    speed: 0,
    reslick: true,
    responsive: [
      { breakpoint: 1000, settings: { slidesToShow: 2, slidesToScroll: 2 } },
      { breakpoint: 768, settings: "unslick" },
    ],
  }, { events: [...lifecycle, "beforeChange", "afterChange"] });
  await goTo(page, id, 3);
  await page.setViewportSize({ width: 500, height: 600 });
  await suspended(page, id).toBe(true);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect(page.locator("#six")).toHaveClass(/slick-initialized/);
  expect(await state(page, id)).toMatchObject({ suspended: false, currentSlide: 2 });
  // Snapped inside the build, without slide-change events.
  expect((await eventNames(page, id)).slice(-3)).toEqual(["unslick", "reInit", "breakpoint"]);
});

test("a destroy() from a clone cleanup during a suspension is final and releases everything", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  const resources = await listenerCounts(page);
  await page.goto(fixture);
  const baseline = await resources(root);
  const result = await page.evaluate(async () => {
    const path = "/dist/modern-slick.js";
    const Slick = (await import(path)).default;
    const log: string[] = [];
    let destroyOnCleanup = false;
    const slick = new Slick("#carousel", {
      speed: 0,
      reslick: true,
      responsive: [{ breakpoint: 768, settings: "unslick" }],
      on: { unslick: () => log.push("unslick"), destroy: () => log.push("destroy") },
      onClone: () => () => {
        if (destroyOnCleanup) slick.destroy();
      },
    });
    destroyOnCleanup = true;
    window.reslickLog = log;
    return slick.destroyed;
  });
  expect(result).toBe(false);
  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(() => page.evaluate(() => window.reslickLog)).toEqual(["unslick", "destroy"]);
  const after = await page.evaluate(async () => {
    const path = "/dist/modern-slick.js";
    const Slick = (await import(path)).default;
    return Slick.getInstance("#carousel");
  });
  expect(after).toBeUndefined();
  const counts = await resources();
  expect({ ...counts.listeners, root: 0 }).toEqual({ ...baseline.listeners, root: 0 });
  expect(counts.observers).toEqual(baseline.observers);
  expect(counts.timers).toEqual(baseline.timers);
});

test("calls from a clone cleanup during a suspension apply to the suspended carousel", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto(fixture);
  await page.evaluate(async () => {
    const path = "/dist/modern-slick.js";
    const Slick = (await import(path)).default;
    let pauseOnCleanup = false;
    const slick = new Slick("#carousel", {
      speed: 0,
      autoplay: true,
      autoplaySpeed: 60_000,
      reslick: true,
      responsive: [{ breakpoint: 768, settings: "unslick" }],
      onClone: () => () => {
        if (pauseOnCleanup) slick.pause();
      },
    });
    pauseOnCleanup = true;
  });
  const read = () => page.evaluate(async () => {
    const path = "/dist/modern-slick.js";
    const slick = (await import(path)).default.getInstance("#carousel");
    return { suspended: slick?.suspended, paused: slick?.paused };
  });
  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(read).toEqual({ suspended: true, paused: true });
});

test("changing respondTo while suspended watches the root from then on", async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 600 });
  await page.goto(fixture);
  await page.evaluate(() => {
    const box = document.createElement("div");
    box.id = "box";
    box.style.width = "600px";
    const carousel = document.querySelector<HTMLElement>("#carousel")!;
    // Follow the container past the fixture's 600px cap.
    carousel.style.width = "100%";
    carousel.before(box);
    box.append(carousel);
  });
  const id = await mount(page, root, { speed: 0, ...unslickBelow768 }, { events: [...lifecycle] });
  expect(await state(page, id)).toMatchObject({ suspended: true });

  await setOption(page, id, "respondTo", "slider", false);
  expect(await state(page, id)).toMatchObject({ suspended: true });
  await page.locator("#box").evaluate((element) => { element.style.width = "900px"; });
  await expect(page.locator(root)).toHaveClass(/slick-initialized/);
  expect(await eventNames(page, id)).toEqual(["init", "breakpoint"]);
});

test("a deferred call that resumes the carousel reports only its own breakpoint", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto(fixture);
  const id = await mount(page, root, { speed: 0, ...unslickBelow768 }, { events: [...lifecycle] });
  await page.evaluate((id) => {
    const slick = window.__slicks.get(id)!.instance;
    slick.on("unslick", () => slick.setOption("responsive", null), { once: true });
  }, id);

  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(() => readEvents(page, id)).toEqual([
    { name: "init" },
    { name: "unslick", breakpoint: 768 },
    { name: "reInit" },
    { name: "breakpoint", breakpoint: null },
  ]);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await readEvents(page, id)).toHaveLength(4);
  expect(await state(page, id)).toMatchObject({ suspended: false });
});
