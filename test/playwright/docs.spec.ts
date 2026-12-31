import { expect, test } from "@playwright/test";

const originalSlide = ".slick-slide:not(.slick-cloned)";

test("the docs load every demo and the complete API reference using local resources", async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => requests.push(request.url()));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/_site/index.html");

  // 17 classic sliders plus the two <slick-carousel> elements. The lazy thumbnail
  // element is far below the viewport: its gallery's asNavFor activates it.
  await expect(page.locator("#demos .demo-slider")).toHaveCount(19);
  await expect(page.locator("#demos .demo-slider.slick-initialized")).toHaveCount(19);
  await expect(page.locator("#element-thumbs > .slick-indicator + .slick-list")).toHaveCount(1);
  expect(await page.evaluate(() => customElements.get("slick-carousel") !== undefined)).toBe(true);
  expect(await page.evaluate(async () => {
    const gallery = document.querySelector("#element-gallery") as HTMLElement & { ready: Promise<unknown>; slick: unknown };
    return (await gallery.ready) === gallery.slick;
  })).toBe(true);
  const elementMarkup = page.locator("#demo-custom-element code.language-html");
  await expect(elementMarkup).toContainText('<slick-carousel id="element-thumbs"');
  await expect(elementMarkup).toContainText('loading="lazy"');
  await expect(elementMarkup).not.toContainText("slick-initialized");

  const snippets = await page.locator("#demos script[type='module'][data-demo]").evaluateAll((scripts) =>
    scripts.map((script) => ({
      source: script.textContent,
      rendered: script.previousElementSibling?.querySelector("code.language-js")?.textContent,
    })),
  );
  expect(snippets).toHaveLength(17);
  for (const { source, rendered } of snippets) {
    expect(rendered).toMatch(/^import (Slick|\{ defineSlickElement \}) from /);
    expect(rendered?.replace(/^ +/gm, "")).toBe(source?.trim().replace(/^ +/gm, ""));
  }

  const originalMarkup = page.locator("#demo-data-attribute code.language-html");
  await expect(originalMarkup).toContainText("data-slick=");
  await expect(originalMarkup).not.toContainText("slick-initialized");
  await expect(page.locator("#single-item-events li")).toHaveText(["init"]);

  const optionKeys = await page.evaluate(async (entry) => {
    const { default: Slick } = await import(entry);
    // Optional options that have no default: onClone and the creation-only on and signal.
    return [...Object.keys(Slick.defaults), "onClone", "on", "signal"].sort();
  }, "./lib/modern-slick.js");
  const optionRows = await page.locator("#settings tr[data-option]").evaluateAll((rows) =>
    rows.map((row) => row.getAttribute("data-option")).sort(),
  );
  expect(optionRows).toEqual(optionKeys);

  const eventRows = await page.locator("#events tr[data-event]").evaluateAll((rows) =>
    rows.map((row) => row.getAttribute("data-event")).sort(),
  );
  expect(eventRows).toEqual([
    "init", "reInit", "destroy", "unslick", "breakpoint", "setPosition",
    "beforeChange", "afterChange", "swipe", "edge", "lazyLoaded", "lazyLoadError",
    "allImagesLoaded",
  ].sort());

  const getterRows = await page.locator("#methods tr[data-getter]").evaluateAll((rows) =>
    rows.map((row) => row.getAttribute("data-getter")),
  );
  expect(getterRows).toEqual([
    "element", "slides", "slideCount", "currentSlide", "animating", "paused", "scrollable", "suspended", "destroyed",
  ]);
  const methodRows = await page.locator("#methods tr[data-method]").evaluateAll((rows) =>
    rows.map((row) => row.getAttribute("data-method")),
  );
  const missing = await page.evaluate(async ({ entry, getters, methods }) => {
    const { default: Slick } = await import(entry);
    const proto = Slick.prototype;
    return [
      ...getters.filter((name) => typeof Object.getOwnPropertyDescriptor(proto, name)?.get !== "function"),
      ...methods.filter((name) => typeof Slick[name] !== "function" && typeof proto[name] !== "function"),
    ];
  }, { entry: "./lib/modern-slick.js", getters: getterRows, methods: methodRows });
  expect(missing).toEqual([]);

  const lazyImage = page.locator("#demo-lazy-loading .slick-current:not(.slick-cloned) img");
  await expect(lazyImage).toBeVisible();
  await expect(lazyImage).toHaveAttribute("src", "img/lazy-1.svg");

  const origin = new URL(page.url()).origin;
  expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
  expect(errors).toEqual([]);
});

test("the docs demonstrate native navigation, slide mutations, filtering, and teardown", async ({ page }) => {
  await page.goto("/_site/index.html");

  const demo = page.locator("#demo-scroll-indicator");
  await demo.getByRole("combobox").selectOption("around");
  await expect(demo.locator(".slick-prev + .slick-indicator-bar + .slick-next")).toBeVisible();
  await demo.getByRole("button", { name: "Next" }).click();
  await expect(demo.locator(".slick-current")).toHaveText("2");

  await page.locator("#demo-single-item").getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator("#single-item-events li")).toHaveText(["init", "beforeChange 0 → 1", "afterChange 1"]);

  const autoplay = page.locator("#demo-autoplay");
  await autoplay.getByRole("button", { name: "Pause autoplay" }).click();
  await expect(autoplay.getByRole("button", { name: "Resume autoplay" })).toBeVisible();
  await autoplay.getByRole("button", { name: "Resume autoplay" }).click();
  await expect(autoplay.getByRole("button", { name: "Pause autoplay" })).toBeVisible();

  const addRemove = page.locator("#demo-add-remove");
  const slides = addRemove.locator(originalSlide);
  await expect(slides).toHaveCount(1);
  await addRemove.getByRole("button", { name: "Add slide" }).click();
  await expect(slides).toHaveCount(2);
  await addRemove.getByRole("button", { name: "Remove slide" }).click();
  await expect(slides).toHaveCount(1);

  const filtering = page.locator("#demo-filtering");
  const labels = filtering.locator(originalSlide).locator("h3");
  const allLabels = Array.from({ length: 12 }, (_, index) => String(index + 1));
  await expect(labels).toHaveText(allLabels);
  await filtering.getByRole("button", { name: "Filter slides", exact: true }).click();
  await expect(labels).toHaveText(allLabels.filter((_, index) => index % 2 === 0));
  await filtering.getByRole("button", { name: "Unfilter slides", exact: true }).click();
  await expect(labels).toHaveText(allLabels);

  const destroyDemo = page.locator("#demo-destroy");
  const destroySlider = destroyDemo.locator(".demo-slider");
  await expect(destroySlider).toHaveClass(/slick-initialized/);
  await destroyDemo.getByRole("button", { name: "Destroy", exact: true }).click();
  await expect(destroySlider).not.toHaveClass(/slick-initialized/);
  await expect(destroyDemo.locator("#destroy-status")).toHaveText("destroyed: true");
  await expect(destroySlider.locator(":scope > div > h3")).toHaveText(["1", "2", "3", "4"]);
  await destroyDemo.getByRole("button", { name: "Re-create", exact: true }).click();
  await expect(destroySlider).toHaveClass(/slick-initialized/);
  await expect(destroyDemo.locator("#destroy-status")).toHaveText("destroyed: false");
  await expect(destroySlider.locator(originalSlide)).toHaveCount(4);
});
