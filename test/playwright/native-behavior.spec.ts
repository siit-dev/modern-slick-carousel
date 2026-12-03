import { expect, test } from "@playwright/test";
import { current, fixture, mount, pauseClock, setOption, trackOffset } from "./helpers";

test("element navigation keeps exact alignment on a partial infinite page", async ({ page }) => {
  await page.goto(fixture);
  const selector = "#element-navigation";
  await mount(page, `<div id="element-navigation" style="width: 240px">
    <div>A</div><div>B</div><div>C</div><div>D</div><div>E</div>
  </div>`, { rows: 0, speed: 0, slidesToShow: 2, slidesToScroll: 2 });
  const state = await page.locator(selector).evaluate(async (root: HTMLElement) => {
    const path = "/dist/modern-slick.js";
    const { default: Slick } = await import(path);
    const slick = Slick.getInstance(root)!;
    slick.goTo(slick.slides[4], true).setPosition();
    return {
      index: slick.currentSlide,
      slideWidth: slick.slides[4].getBoundingClientRect().width,
      active: Array.from(root.querySelectorAll(".slick-slide.slick-active"), (slide) =>
        slide.getAttribute("data-slick-index"),
      ),
    };
  });
  expect(state.index).toBe(4);
  expect(state.active).toEqual(["4", "5"]);
  expect(await trackOffset(page, selector)).toBeCloseTo(-6 * state.slideWidth);
});

test("autoplay, hover, focus and selection respond to live option changes", async ({ page }) => {
  await page.goto(fixture);
  await pauseClock(page);
  const selector = "#live-options";
  const id = await mount(page, `<div id="live-options">
    <div><button>A</button></div><div>B</div><div>C</div><div>D</div>
  </div>`, {
    rows: 0, speed: 0, dots: true, autoplaySpeed: 100,
    pauseOnHover: false, pauseOnDotsHover: false, pauseOnFocus: false,
  });
  const root = page.locator(selector);
  const list = root.locator(".slick-list");
  await list.dispatchEvent("mouseenter");
  await setOption(page, id, "autoplay", true, false);
  await setOption(page, id, "pauseOnHover", true, false);
  await page.clock.runFor(100);
  expect(await current(page, id)).toBe(0);
  await setOption(page, id, "pauseOnHover", false, false);
  await page.clock.runFor(100);
  expect(await current(page, id)).toBe(1);

  const dot = root.locator(".slick-dots li").first();
  await dot.dispatchEvent("mouseenter");
  await setOption(page, id, "pauseOnDotsHover", true, false);
  await page.clock.runFor(100);
  expect(await current(page, id)).toBe(1);
  await dot.dispatchEvent("mouseleave");
  await setOption(page, id, "autoplaySpeed", 250, false);
  await page.clock.runFor(249);
  expect(await current(page, id)).toBe(1);
  await page.clock.runFor(1);
  expect(await current(page, id)).toBe(2);

  await setOption(page, id, "focusOnSelect", true, false);
  const first = root.locator('.slick-slide[data-slick-index="0"] button');
  await first.dispatchEvent("click");
  expect(await current(page, id)).toBe(0);
  await first.focus();
  await setOption(page, id, "pauseOnFocus", true, false);
  await page.clock.runFor(250);
  expect(await current(page, id)).toBe(0);
  await setOption(page, id, "pauseOnFocus", false, false);
  await page.clock.runFor(250);
  expect(await current(page, id)).toBe(1);
  await setOption(page, id, "autoplay", false, false);
  await page.clock.runFor(500);
  expect(await current(page, id)).toBe(1);
});

for (const mode of ["transform", "left", "fade"] as const) {
  test(`native non-CSS animation progresses and completes after its duration (${mode})`, async ({ page }) => {
    await page.goto("/test/playwright/fixtures/transitions.html");
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(60_000);
    await page.evaluate(async (mode) => {
      const { default: Slick } = await import("/dist/modern-slick.js");
      const root = document.createElement("div");
      root.id = "native-animation";
      root.style.width = "400px";
      root.innerHTML = "<div>A</div><div>B</div><div>C</div>";
      document.body.append(root);
      const slick = new Slick(root, {
        rows: 0, infinite: false, speed: 250, useCSS: false,
        useTransform: mode !== "left", fade: mode === "fade",
      });
      root.dataset.completed = "false";
      slick.on("afterChange", () => { root.dataset.completed = "true"; });
      slick.next();
    }, mode);
    const root = page.locator("#native-animation");
    const readValue = () => root.evaluate((root, mode) => {
      if (mode === "fade") {
        return Number(getComputedStyle(root.querySelector('[data-slick-index="1"]')!).opacity);
      }
      const style = getComputedStyle(root.querySelector(".slick-track")!);
      return mode === "left" ? parseFloat(style.left) : new DOMMatrixReadOnly(style.transform).m41;
    }, mode);
    const start = await readValue();
    await page.clock.runFor(96);
    const middle = await readValue();
    expect(await root.getAttribute("data-completed")).toBe("false");
    await page.clock.runFor(250);
    expect(await root.getAttribute("data-completed")).toBe("true");
    const end = await readValue();
    expect(middle).toBeGreaterThan(Math.min(start, end));
    expect(middle).toBeLessThan(Math.max(start, end));
  });
}

test("loop clones support native delegation, initialization and original lookup", async ({ page }) => {
  await page.goto("/test/playwright/fixtures/transitions.html");
  const result = await page.evaluate(async () => {
    const { default: Slick } = await import("/dist/modern-slick.js");
    const root = document.createElement("div");
    root.innerHTML = '<div id="first"><button id="action">A</button><select><option>A</option><option>B</option></select></div><div>B</div><div>C</div>';
    const original = root.firstElementChild as HTMLElement;
    original.querySelector("select")!.selectedIndex = 1;
    document.body.append(root);
    let direct = 0, delegated = 0;
    const slick = new Slick(root, { rows: 0, speed: 0, onClone(clone: HTMLElement) {
      clone.querySelector("button")?.addEventListener("click", () => direct++);
    } });
    root.addEventListener("click", event => { if ((event.target as Element).matches("button")) delegated++; });
    const clone = root.querySelector<HTMLElement>('.slick-cloned[data-slick-index="3"]')!;
    clone.querySelector("button")!.click();
    const state = { direct, delegated, original: slick.getOriginalSlide(clone) === original,
      ids: clone.querySelectorAll("[id]").length + Number(clone.hasAttribute("id")), selected: clone.querySelector("select")!.selectedIndex };
    slick.destroy(); root.remove();
    return state;
  });
  expect(result).toEqual({ direct: 1, delegated: 1, original: true, ids: 0, selected: 1 });
});


test("element-based JS animations preserve Slick's per-element queue", async ({ page }) => {
  await page.goto("/test/playwright/fixtures/transitions.html");
  for (const options of [{ useTransform: false }, { useCSS: false, fade: true }]) {
    const result = await page.evaluate(async (options) => {
      const { default: Slick } = await import("/dist/modern-slick.js");
      const root = document.createElement("div");
      root.style.width = "400px";
      root.innerHTML = "<div>A</div><div>B</div><div>C</div>";
      document.body.append(root);
      const slick = new Slick(root, {
        rows: 0, infinite: false, waitForAnimate: false, speed: 180, ...options,
      });

      const changes: { index: number; time: number }[] = [];
      const completion = new Promise<void>(resolve => {
        root.addEventListener("slick:afterChange", event => {
          changes.push({ index: event.detail.currentSlide, time: performance.now() });
          if (changes.length === 2) resolve();
        });
      });

      slick.next();
      // Return to the first slide for fade: the two animations target
      // the same elements. Left/top animation always targets the track.
      if (options.fade) slick.prev();
      else slick.next();

      await completion;
      const finalSlide = slick.currentSlide;
      slick.destroy();
      root.remove();
      return {
        indexes: changes.map(change => change.index),
        interval: changes[1].time - changes[0].time,
        finalSlide,
      };
    }, options);

    expect(result.indexes).toEqual(options.fade ? [1, 0] : [1, 2]);
    // Independent RAF loops finish together; a queue completes the
    // second animation only after another full duration.
    expect(result.interval).toBeGreaterThanOrEqual(120);
    expect(result.finalSlide).toBe(options.fade ? 0 : 2);
  }
});


test("clone cleanup runs once per clone on rebuild and destroy", async ({ page }) => {
  await page.goto("/test/playwright/fixtures/transitions.html");
  const result = await page.evaluate(async () => {
    const { default: Slick } = await import("/dist/modern-slick.js");
    const root = document.createElement("div");
    root.innerHTML = "<div>A</div><div>B</div><div>C</div>";
    document.body.append(root);
    const created = new Set<HTMLElement>();
    const cleaned = new Map<HTMLElement, number>();
    let earlyDisconnect = false;
    const slick = new Slick(root, {
      rows: 0,
      speed: 0,
      onClone(clone: HTMLElement) {
        created.add(clone);
        return () => {
          if (!clone.isConnected) earlyDisconnect = true;
          cleaned.set(clone, (cleaned.get(clone) ?? 0) + 1);
        };
      },
    });
    const verify = (previous: HTMLElement[] = []) => {
      const active = new Set(root.querySelectorAll<HTMLElement>(".slick-cloned"));
      return active.size > 0 && previous.every(clone => !active.has(clone) && !clone.isConnected) &&
        [...created].every(clone => active.has(clone) ? !cleaned.has(clone) : cleaned.get(clone) === 1);
    };
    const initialized = verify();
    const beforeAdd = [...created];
    slick.addSlide("<div>D</div>");
    const afterAdd = verify(beforeAdd);
    const beforeSetOption = [...created];
    slick.setOption("slidesToShow", 2);
    const afterSetOption = verify(beforeSetOption);
    const beforeRefresh = [...created];
    slick.refresh();
    const afterRefresh = verify(beforeRefresh);
    slick.destroy();
    slick.destroy();
    const allCleaned = created.size > 0 &&
      [...created].every(clone => cleaned.get(clone) === 1 && !clone.isConnected);
    root.remove();
    return { initialized, afterAdd, afterSetOption, afterRefresh, allCleaned, earlyDisconnect };
  });
  expect(result).toEqual({
    initialized: true, afterAdd: true, afterSetOption: true, afterRefresh: true,
    allCleaned: true, earlyDisconnect: false,
  });
});

for (const boxSizing of ["content-box", "border-box"] as const) {
  test(`JS adaptive height uses CSS height units with ${boxSizing}`, async ({ page }) => {
    await page.goto("/test/playwright/fixtures/transitions.html");
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(60_000);
    const initial = await page.evaluate(async (boxSizing) => {
      const { default: Slick } = await import("/dist/modern-slick.js");
      const root = document.createElement("div");
      root.id = "adaptive-box-model";
      root.style.width = "400px";
      root.innerHTML = '<div style="height: 180px">Tall</div><div style="height: 80px">Short</div>';
      document.body.append(root);
      const slick = new Slick(root, {
        rows: 0, infinite: false, adaptiveHeight: true, useCSS: false,
        speed: 200, easing: "linear",
      });
      const list = root.querySelector<HTMLElement>(".slick-list")!;
      Object.assign(list.style, {
        boxSizing, padding: "15px 0", border: "5px solid transparent",
      });
      slick.setPosition();
      root.dataset.changes = "0";
      root.addEventListener("slick:afterChange", () => {
        root.dataset.changes = String(Number(root.dataset.changes) + 1);
      });
      const cssHeight = parseFloat(getComputedStyle(list).height);
      const rectHeight = list.getBoundingClientRect().height;
      slick.next();
      return { cssHeight, rectHeight };
    }, boxSizing);
    expect(initial.cssHeight).toBeCloseTo(180, 0);
    expect(initial.rectHeight).toBeCloseTo(boxSizing === "content-box" ? 220 : 180, 0);
    await page.clock.runFor(32);
    const readHeight = () => page.locator("#adaptive-box-model .slick-list").evaluate(list =>
      parseFloat(getComputedStyle(list).height));
    const intermediate = await readHeight();
    expect(intermediate).toBeLessThan(initial.cssHeight);
    expect(intermediate).toBeGreaterThan(80);
    await page.clock.runFor(220);
    expect(await readHeight()).toBeCloseTo(80, 0);
    await expect(page.locator("#adaptive-box-model")).toHaveAttribute("data-changes", "1");
  });
}
