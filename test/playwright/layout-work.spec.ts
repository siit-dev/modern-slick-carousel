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

test("a container resize is handled when the root has a scrollbar gutter", async ({ page }) => {
  await openPage(page, 1);
  await page.addStyleTag({ content: `
    .slider { box-sizing: border-box; overflow-y: scroll; scrollbar-gutter: stable; }
    .slider::-webkit-scrollbar { width: 15px; }` });
  const difference = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector<HTMLElement>(".slider")!;
    const slick = new Slick(slider, { arrows: false });
    const wait = () => new Promise((resolve) => setTimeout(resolve, 200));
    await wait();
    slider.style.width = "315px";
    await wait();
    return slider.querySelector(".slick-list")!.clientWidth - parseFloat(slick.slides[0].style.width);
  });
  expect(difference).toBe(0);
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
