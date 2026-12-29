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
  test.skip(browserName === "webkit", "WebKit keeps the finished transition running, also in 4.0.0");
  await openPage(page, 1);
  const positions = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector(".slider")!;
    const slick = new Slick(slider, { speed: 400, initialSlide: 4, respectReducedMotion: false });
    const track = slider.querySelector<HTMLElement>(".slick-track")!;
    const left = () => new DOMMatrix(getComputedStyle(track).transform).m41;
    const start = left();
    // The loop to the first slide ends on its clone, and then jumps to the original.
    await new Promise<void>((resolve) => {
      slick.on("afterChange", () => { slick.next(); resolve(); }, { once: true });
      slick.next();
    });
    return { start, afterLoop: left() };
  });
  expect(positions.start).toBe(-1500);
  // From the first slide at -300 to the second at -600, not back from the clone at -1800.
  expect(positions.afterLoop).toBeGreaterThan(-601);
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
