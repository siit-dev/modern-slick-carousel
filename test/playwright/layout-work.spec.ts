import { expect, test, type Page } from "@playwright/test";

async function openPage(page: Page, count: number): Promise<void> {
  await page.goto("/slick/slick.css");
  const slides = Array.from({ length: 5 }, (_, i) => `<div><p>Slide ${i + 1}</p></div>`).join("");
  await page.setContent(`<!doctype html>
    <link rel="stylesheet" href="/slick/slick.css">
    <style>.slider { width: 300px; margin: 0 auto; }</style>
    ${`<div class="slider">${slides}</div>`.repeat(count)}`);
}

for (const infinite of [true, false]) {
  test(`starting a carousel takes at most two layouts, infinite ${infinite}`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Layout counts come from the Chrome DevTools protocol");
    await openPage(page, 10);
    await page.evaluate(async () => {
      const url = "/dist/modern-slick.js";
      Object.assign(window, { Slick: (await import(url)).default });
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const layouts = async () =>
      (await cdp.send("Performance.getMetrics")).metrics.find(({ name }) => name === "LayoutCount")!.value;

    const before = await layouts();
    const widths = await page.evaluate((infinite) => {
      const { Slick } = window as unknown as { Slick: typeof import("../../dist/modern-slick.js").default };
      return Slick.init(".slider", { infinite, dots: true }).map(({ slides }) => slides[0].style.width);
    }, infinite);
    const used = await layouts() - before;

    expect(widths).toEqual(Array(10).fill("300px"));
    expect(used).toBeGreaterThan(0);
    // One spare layout for the page itself.
    expect(used).toBeLessThanOrEqual(21);
  });
}

test("a move made right after a loop starts from the slide the loop ended on", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit starts it from the clone, also in 4.0.0");
  await openPage(page, 1);
  const move = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector(".slider")!;
    const slick = new Slick(slider, { speed: 400, initialSlide: 4, respectReducedMotion: false });
    const track = slider.querySelector<HTMLElement>(".slick-track")!;
    const left = () => new DOMMatrix(getComputedStyle(track).transform).m41;
    // The loop to the first slide ends on its clone, and then jumps to the original.
    await new Promise<void>((resolve) => {
      slick.on("afterChange", () => resolve(), { once: true });
      slick.next();
    });
    slick.next();
    return { from: left(), to: track.style.transform, slide: slick.currentSlide };
  });
  expect(move.slide).toBe(1);
  expect(move.to).toContain("-600px");
  // It starts near the first slide at -300, not at the clone at -1800 or at its end.
  expect(move.from).toBeLessThanOrEqual(-300);
  expect(move.from).toBeGreaterThan(-450);
});

test("the first setPosition event still reports a loading carousel", async ({ page }) => {
  await openPage(page, 1);
  const states = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector(".slider")!;
    const states: [boolean, string][] = [];
    const record = () => states.push([
      slider.classList.contains("slick-loading"),
      getComputedStyle(slider.querySelector(".slick-slide")!).visibility,
    ]);
    new Slick(slider, { on: { setPosition: record } });
    record();
    return states;
  });
  expect(states).toEqual([[true, "hidden"], [false, "visible"], [false, "visible"]]);
});

test("loading styles apply from the first measurement", async ({ page }) => {
  await openPage(page, 1);
  await page.addStyleTag({ content: `
    .slick-loading .slick-list { padding: 0 20px; }
    .slick-slide { transition: opacity 5s linear; }
    .slick-loading .slick-slide { opacity: 0; }` });
  const state = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector(".slider")!;
    const widths: string[] = [];
    const slick = new Slick(slider, {
      on: { setPosition: () => widths.push(slider.querySelector<HTMLElement>(".slick-slide")!.style.width) },
    });
    return { widths, opacity: Number(getComputedStyle(slick.slides[0]).opacity) };
  });
  expect(state.widths).toEqual(["260px", "300px"]);
  expect(state.opacity).toBeLessThan(0.5);
});

test("a fade started right after construction animates both slides", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "The other browsers skip the incoming transition, also in 4.0.0");
  await openPage(page, 1);
  const opacities = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    Object.defineProperty(document, "readyState", { configurable: true, value: "loading" });
    const slick = new Slick(document.querySelector(".slider")!, {
      fade: true, observeResize: false, speed: 5000, respectReducedMotion: false,
    });
    slick.next();
    return (slick.slides as HTMLElement[]).slice(0, 2).map((slide) => Number(getComputedStyle(slide).opacity));
  });
  expect(opacities[0]).toBeGreaterThan(0.5);
  expect(opacities[1]).toBeLessThan(0.5);
});

test("a resize inside a setPosition listener is still handled", async ({ page }) => {
  await openPage(page, 0);
  const widths = await page.evaluate(async () => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "width: 400px; border: 0";
    document.body.append(frame);
    const inner = frame.contentDocument!;
    inner.body.style.margin = "0";
    inner.body.innerHTML = "<div class='slider'><div>1</div><div>2</div><div>3</div></div>";
    const script = inner.createElement("script");
    script.type = "module";
    script.textContent = `import Slick from "${location.origin}/dist/modern-slick.js"; parent.InnerSlick = Slick; parent.dispatchEvent(new Event("inner"));`;
    const ready = new Promise((resolve) => addEventListener("inner", resolve, { once: true }));
    inner.body.append(script);
    await ready;
    const { InnerSlick } = window as unknown as { InnerSlick: typeof import("../../dist/modern-slick.js").default };
    const slider = inner.querySelector(".slider")!;
    const widths: string[] = [];
    new InnerSlick(slider, { observeResize: false, on: { setPosition: () => {
      widths.push(slider.querySelector<HTMLElement>(".slick-slide")!.style.width);
      if (widths.length === 2) {
        frame.style.width = "270px";
        void frame.contentWindow!.innerWidth;
      }
    } } });
    await new Promise((resolve) => setTimeout(resolve, 300));
    return widths;
  });
  expect(widths).toEqual(["400px", "400px", "270px"]);
});

test("slide widths keep the clamped edges of narrow slides", async ({ page }) => {
  await openPage(page, 1);
  await page.addStyleTag({ content: ".slick-slide { max-width: 5px; margin-right: -20px; }" });
  const width = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    return new Slick(document.querySelector(".slider")!, {}).slides[0].style.width;
  });
  expect(width).toBe("305px");
});

test("built markup keeps form slides, class order and overridden arrows", async ({ page }) => {
  await openPage(page, 1);
  await page.addStyleTag({ content: ".override .slick-next { display: block !important; }" });
  const state = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector(".slider")!;
    slider.innerHTML = "<form><input name='nextElementSibling'><input name='checkVisibility'></form><div>B</div><div>C</div>";
    const arrow = document.createElement("button");
    arrow.className = "slick-disabled custom";
    slider.before(arrow);
    const slick = new Slick(slider, {
      rows: 0, infinite: false, prevArrow: arrow,
      on: { setPosition: () => slider.classList.add("override") },
    });
    return {
      slides: slick.slides.map((slide: Element) => slide.tagName),
      arrow: arrow.className,
      next: slider.querySelector<HTMLElement>(".slick-next")!.style.display,
    };
  });
  expect(state).toEqual({ slides: ["FORM", "DIV", "DIV"], arrow: "custom slick-arrow slick-disabled", next: "none" });
});

test("a form with a control named children can still be the root", async ({ page }) => {
  await openPage(page, 0);
  const count = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    document.body.innerHTML = "<form><input name='children'><div class='step'>1</div><div class='step'>2</div></form>";
    return new Slick(document.querySelector("form")!, { rows: 0, slide: ".step" }).slides.length;
  });
  expect(count).toBe(0);
});

test("an arrow that shows its companion keeps the companion's display", async ({ page }) => {
  await openPage(page, 1);
  const display = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const next = document.createElement("button");
    customElements.define("linked-arrow", class extends HTMLElement {
      static observedAttributes = ["style"];
      attributeChangedCallback() {
        if (this.style.display === "" && next.style.display === "none") next.style.display = "inline-flex";
      }
    });
    const previous = document.createElement("linked-arrow");
    const slider = document.querySelector(".slider")!;
    slider.before(previous, next);
    new Slick(slider, { prevArrow: previous, nextArrow: next });
    return next.style.display;
  });
  expect(display).toBe("inline-flex");
});

/** A one-slide carousel with adaptive height, whose slides have the given heights. */
async function openAdaptive(page: Page, heights: number[], options: object = {}): Promise<void> {
  await openPage(page, 1);
  await page.evaluate(async ({ heights, options }) => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector<HTMLElement>(".slider")!;
    slider.innerHTML = heights.map((height) => `<div><div style="height: ${height}px"></div></div>`).join("");
    const slick = new Slick(slider, { adaptiveHeight: true, rows: 0, arrows: false, respectReducedMotion: false, ...options });
    Object.assign(window, { slick, list: slider.querySelector(".slick-list") });
    await new Promise((resolve) => setTimeout(resolve, 100));
  }, { heights, options });
}
type Adaptive = { slick: import("../../dist/modern-slick.js").default; list: HTMLElement };

test("an animated height is measured when the move starts and ends, not on every frame", async ({ page }) => {
  await openAdaptive(page, [100, 300, 200], { speed: 400 });
  const result = await page.evaluate(async () => {
    const { slick, list } = window as unknown as Adaptive;
    const heights = new Set<number>();
    let reads = 0;
    const read = Element.prototype.getClientRects;
    Element.prototype.getClientRects = function () { reads++; return read.call(this); };
    await new Promise<void>((resolve) => {
      const frame = () => { heights.add(list.offsetHeight); if (!done) requestAnimationFrame(frame); };
      let done = false;
      slick.on("setPosition", () => { done = true; resolve(); }, { once: true });
      slick.next();
      requestAnimationFrame(frame);
    });
    Element.prototype.getClientRects = read;
    return { frames: heights.size, reads, height: list.style.height };
  });
  expect(result.height).toBe("300px");
  expect(result.frames).toBeGreaterThan(4);
  // The positioning after the move measures twice. One read is spare.
  expect(result.reads).toBeLessThanOrEqual(3);
});

test("a resize during and after an animated height is still handled", async ({ page }) => {
  await openAdaptive(page, [100, 300, 200], { speed: 300 });
  const widths = await page.evaluate(async () => {
    const { slick } = window as unknown as Adaptive;
    const slider = document.querySelector<HTMLElement>(".slider")!;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const widths: string[] = [];
    const record = () => widths.push(slick.slides[0].style.width);
    slick.next();
    await wait(120);
    slider.style.width = "250px";
    await wait(120);
    record();
    await wait(300);
    // Back to a width that matched before, then hidden and shown again.
    slider.style.width = "300px";
    await wait(100);
    record();
    slider.style.display = "none";
    await wait(100);
    slider.style.display = "";
    slider.style.width = "280px";
    await wait(100);
    record();
    return widths;
  });
  expect(widths).toEqual(["250px", "300px", "280px"]);
});

test("adaptive height skips the animation only for less than a pixel", async ({ page }) => {
  await openAdaptive(page, [100, 100.4, 102], { speed: 300 });
  const moves = await page.evaluate(async () => {
    const { slick, list } = window as unknown as Adaptive;
    const moves: [string, number, string][] = [];
    for (let i = 0; i < 2; i++) {
      let animations = 0;
      let changed = "";
      let started = "";
      slick.on("afterChange", () => { changed = list.style.height; }, { once: true });
      await new Promise<void>((resolve) => {
        slick.on("setPosition", () => resolve(), { once: true });
        slick.next();
        started = list.style.height;
        requestAnimationFrame(() => { animations = list.getAnimations().length; });
      });
      moves.push([started, animations, changed]);
    }
    return moves;
  });
  const round = (height: string) => Math.round(parseFloat(height) * 10) / 10;
  expect(moves.map(([started, animations, changed]) => [round(started), animations, round(changed)]))
    .toEqual([[100.4, 0, 100.4], [102, 1, 102]]);
});

test("a slide that grows during a move between equal heights still animates", async ({ page }) => {
  await openAdaptive(page, [100, 100, 100], { speed: 400 });
  const { middle, end } = await page.evaluate(async () => {
    const { slick, list } = window as unknown as Adaptive;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    slick.next();
    await wait(50);
    (slick.slides[1].firstElementChild as HTMLElement).style.height = "300px";
    slick.setPosition();
    const middle = list.offsetHeight;
    await wait(900);
    return { middle, end: list.offsetHeight };
  });
  expect(middle).toBeLessThan(150);
  expect(end).toBe(300);
});

test("a height set in another unit still animates", async ({ page }) => {
  await openAdaptive(page, [100, 100, 100], { speed: 400 });
  const [height, animations] = await page.evaluate(() => {
    const { slick, list } = window as unknown as Adaptive;
    list.parentElement!.style.height = "400px";
    list.style.height = "100%";
    slick.next();
    return [list.style.height, list.getAnimations().length] as const;
  });
  expect(height).toBe("100px");
  expect(animations).toBe(1);
});

test("a move interrupted before its height settles animates to the new height", async ({ page }) => {
  await openAdaptive(page, [100, 300, 300.4], { speed: 400, waitForAnimate: false });
  const { middle, target } = await page.evaluate(async () => {
    const { slick, list } = window as unknown as Adaptive;
    slick.next();
    await new Promise((resolve) => setTimeout(resolve, 100));
    slick.next();
    return { middle: list.offsetHeight, target: list.style.height };
  });
  expect(middle).toBeLessThan(299);
  expect(parseFloat(target)).toBeCloseTo(300.4, 1);
});

test("a move takes over a height transition of the page", async ({ page }) => {
  await openAdaptive(page, [300, 100.4, 100], { speed: 200 });
  await page.addStyleTag({ content: ".slick-list { transition: height 5s linear; }" });
  const { middle, end } = await page.evaluate(async () => {
    const { slick, list } = window as unknown as Adaptive;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    (slick.slides[0].firstElementChild as HTMLElement).style.height = "100px";
    slick.setPosition();
    await wait(100);
    const middle = list.offsetHeight;
    slick.next();
    await wait(180);
    return { middle, end: list.offsetHeight };
  });
  expect(middle).toBeGreaterThan(250);
  expect(end).toBeLessThan(200);
});

test("an adaptive move updates the style once before it animates", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Style counts come from the Chrome DevTools protocol");
  await openAdaptive(page, [100, 300, 200]);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const updates = async () =>
    (await cdp.send("Performance.getMetrics")).metrics.find(({ name }) => name === "RecalcStyleCount")!.value;
  const before = await updates();
  await page.evaluate(() => {
    const { slick, list } = window as unknown as Adaptive;
    // A style change to update, as slide changes leave under most stylesheets.
    list.style.color = "red";
    slick.next();
    // Without the carousel, the next frame has nothing to update.
    document.body.replaceChildren();
  });
  expect(await updates() - before).toBe(1);
});

for (const edge of ["margin: 0 2%", "padding: 0 2%", "border: solid; border-width: 0 3px", "margin: 0"]) {
  test(`slides are sized with their edges from the first setPosition, ${edge}`, async ({ page }) => {
    await openPage(page, 1);
    await page.addStyleTag({ content: `.slider .slick-slide { ${edge}; }` });
    const widths = await page.evaluate(async () => {
      const url = "/dist/modern-slick.js";
      const { default: Slick } = await import(url);
      const widths: string[] = [];
      new Slick(document.querySelector(".slider")!, {
        on: { setPosition: ({ slick }: { slick: Adaptive["slick"] }) => widths.push(slick.slides[0].style.width) },
      });
      return widths;
    });
    expect(widths).toHaveLength(2);
    expect(widths[0]).toBe(widths[1]);
    if (edge === "margin: 0") expect(widths[0]).toBe("300px");
    else expect(parseFloat(widths[0])).toBeLessThan(300);
  });
}

test("slides get the edges that depend on the track before the first setPosition", async ({ page }) => {
  await openPage(page, 1);
  await page.addStyleTag({ content: ".slick-slide { height: 100px; padding-right: max(0px, calc(10% - 30px)); }" });
  const states = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector(".slider")!;
    slider.innerHTML = "<div>A</div><div>B</div>";
    const states: [string, number][] = [];
    new Slick(slider, {
      infinite: false,
      on: { setPosition: ({ slick }: { slick: Adaptive["slick"] }) => states.push([
        slick.slides[0].style.width, slider.querySelector<HTMLElement>(".slick-list")!.offsetHeight,
      ]) },
    });
    return states;
  });
  expect(states).toEqual([["270px", 100], ["270px", 100]]);
});

test("an arrow that hides its companion in another way still leaves it shown", async ({ page }) => {
  await openPage(page, 1);
  const display = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const next = document.createElement("button");
    customElements.define("linked-arrow", class extends HTMLElement {
      static observedAttributes = ["style"];
      attributeChangedCallback() {
        if (this.style.display === "" && next.style.display === "none") next.style.display = "var(--closed, none)";
      }
    });
    const previous = document.createElement("linked-arrow");
    const slider = document.querySelector(".slider")!;
    slider.before(previous, next);
    new Slick(slider, { prevArrow: previous, nextArrow: next });
    return getComputedStyle(next).display;
  });
  expect(display).not.toBe("none");
});

test("an arrow that its companion's style kept visible is shown afterwards", async ({ page }) => {
  await openPage(page, 1);
  await page.addStyleTag({
    content: '.slick-prev[style*="display: none"] ~ .slick-next { display: block !important; }',
  });
  const display = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector(".slider")!;
    new Slick(slider, {});
    return getComputedStyle(slider.querySelector(".slick-next")!).display;
  });
  expect(display).not.toBe("none");
});
