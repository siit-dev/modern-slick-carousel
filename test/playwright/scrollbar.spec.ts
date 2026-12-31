import { expect, test, type Page } from "@playwright/test";

// Playwright hides scrollbars in Chromium by default.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

async function openPage(page: Page, count: number): Promise<void> {
  await page.goto("/slick/slick.css");
  const slides = Array.from({ length: 5 }, (_, i) => `<div><p>Slide ${i + 1}</p></div>`).join("");
  await page.setContent(`<!doctype html>
    <link rel="stylesheet" href="/slick/slick.css">
    <style>.slider { width: 300px; margin: 0 auto; }</style>
    ${`<div class="slider">${slides}</div>`.repeat(count)}`);
}

test("a container resize is handled when the root has a scrollbar gutter", async ({ page, browserName }) => {
  test.skip(browserName === "firefox", "Firefox cannot size its scrollbar");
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
    if (slider.offsetWidth - slider.clientWidth !== 15) throw new Error("No scrollbar");
    slider.style.width = "315px";
    await wait();
    return slider.querySelector(".slick-list")!.clientWidth - parseFloat(slick.slides[0].style.width);
  });
  expect(difference).toBe(0);
});

for (const border of [0, 15]) test(`a suspended carousel is built when a scrollbar takes the width it gained, border ${border}px`, async ({ page, browserName }) => {
  test.skip(browserName === "firefox", "Firefox cannot size its scrollbar");
  await openPage(page, 1);
  await page.addStyleTag({ content: ".slider { box-sizing: border-box; height: 100px; } .slider::-webkit-scrollbar { width: 15px; }" });
  const state = await page.evaluate(async (border) => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector<HTMLElement>(".slider")!;
    const wait = () => new Promise((resolve) => setTimeout(resolve, 200));
    slider.style.cssText = `width: ${300 + border}px; border-right: ${border}px solid transparent;`;
    new Slick(slider, {
      respondTo: "slider", reslick: true, arrows: false, responsive: [{ breakpoint: 310, settings: "unslick" }],
    });
    await wait();
    const before = slider.classList.contains("slick-initialized");
    // The first height change makes the observer remember the current width.
    slider.style.height = "110px";
    await wait();
    slider.style.cssText = "width: 315px; height: 120px; overflow-y: scroll;";
    await wait();
    if (slider.offsetWidth - slider.clientWidth !== 15) throw new Error("No scrollbar");
    return [before, slider.classList.contains("slick-initialized")];
  }, border);
  expect(state).toEqual([false, true]);
});

test("a suspended carousel is built when the root loses its scrollbar and as much width", async ({ page, browserName }) => {
  test.skip(browserName === "firefox", "Firefox cannot size its scrollbar");
  await openPage(page, 1);
  await page.addStyleTag({ content: ".slider { box-sizing: border-box; } .slider::-webkit-scrollbar { width: 15px; }" });
  const state = await page.evaluate(async () => {
    const url = "/dist/modern-slick.js";
    const { default: Slick } = await import(url);
    const slider = document.querySelector<HTMLElement>(".slider")!;
    const wait = () => new Promise((resolve) => setTimeout(resolve, 200));
    slider.style.cssText = "width: 315px; height: 100px; overflow-y: scroll;";
    if (slider.offsetWidth - slider.clientWidth !== 15) throw new Error("No scrollbar");
    new Slick(slider, {
      respondTo: "slider", mobileFirst: true, reslick: true, arrows: false,
      responsive: [{ breakpoint: 310, settings: "unslick" }],
    });
    await wait();
    const before = slider.classList.contains("slick-initialized");
    slider.style.height = "110px";
    await wait();
    slider.style.cssText = "width: 300px; height: 120px;";
    await wait();
    return [before, slider.classList.contains("slick-initialized")];
  });
  expect(state).toEqual([false, true]);
});
