import { expect, test, type Page } from "@playwright/test";
import { fixture } from "./helpers";

const slides = '<div class="panel">A</div><div class="panel">B</div><div class="panel">C</div>';

declare global {
  interface Window {
    elementLog?: string[];
  }
}

async function define(page: Page) {
  await page.evaluate(async () => {
    const path = "/dist/element.js";
    (await import(path)).defineSlickElement();
  });
}

function insert(page: Page, html: string, parent = "body") {
  return page.evaluate(({ html, parent }) => {
    document.querySelector(parent)!.insertAdjacentHTML("beforeend", html);
  }, { html, parent });
}

function instanceState(page: Page, selector: string) {
  return page.evaluate(async (selector) => {
    const path = "/dist/modern-slick.js";
    const Slick = (await import(path)).default;
    const element = document.querySelector(selector) as HTMLElement & { slick?: unknown };
    const slick = Slick.getInstance(element);
    return {
      created: slick !== undefined,
      same: slick !== undefined && element.slick === slick,
      slideCount: slick?.slideCount,
      suspended: slick?.suspended,
      slidesToShow: slick?.getOption("slidesToShow"),
    };
  }, selector);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto(fixture);
});

test("an element runs a carousel on its children with options from its attribute", async ({ page }) => {
  await define(page);
  await insert(page, `<slick-carousel id="el" options='{"slidesToShow": 2, "speed": 0}'>${slides}</slick-carousel>`);
  const ready = await page.evaluate(async () => {
    const element = document.querySelector("slick-carousel")!;
    const slick = await element.ready;
    return slick === element.slick && slick.element === element;
  });
  expect(ready).toBe(true);
  await expect(page.locator("#el")).toHaveClass(/slick-initialized/);
  expect(await instanceState(page, "#el")).toMatchObject({ created: true, same: true, slideCount: 3, slidesToShow: 2 });
  expect(await page.locator("#el").evaluate((element) => getComputedStyle(element).display)).toBe("block");
});

test("the options property overrides the attribute and rebuilds a running carousel", async ({ page }) => {
  await define(page);
  await insert(page, `<slick-carousel id="el" options='{"slidesToShow": 2, "speed": 0}'>${slides}</slick-carousel>`);
  const first = await page.evaluate(async () => {
    const element = document.querySelector("slick-carousel")!;
    const slick = await element.ready;
    element.options = { slidesToShow: 1 };
    const next = await element.ready;
    return { replaced: next !== slick, oldDestroyed: slick.destroyed, slidesToShow: next.getOption("slidesToShow") };
  });
  expect(first).toEqual({ replaced: true, oldDestroyed: true, slidesToShow: 1 });

  const second = await page.evaluate(async () => {
    const element = document.querySelector("slick-carousel")!;
    const slick = await element.ready;
    element.setAttribute("options", '{"slidesToShow": 3, "dots": true}');
    const next = await element.ready;
    // The property still wins over the attribute for the keys it sets.
    return { replaced: next !== slick, slidesToShow: next.getOption("slidesToShow"), dots: next.getOption("dots") };
  });
  expect(second).toEqual({ replaced: true, slidesToShow: 1, dots: true });
});

test("an options property set before definition is kept", async ({ page }) => {
  await insert(page, `<slick-carousel id="el">${slides}</slick-carousel>`);
  await page.locator("#el").evaluate((element) => {
    (element as unknown as { options: object }).options = { slidesToShow: 2, speed: 0 };
  });
  await define(page);
  await expect(page.locator("#el")).toHaveClass(/slick-initialized/);
  expect(await instanceState(page, "#el")).toMatchObject({ slidesToShow: 2 });
});

test("loading=lazy waits for the element to come near the viewport, and activate() starts it", async ({ page }) => {
  await define(page);
  await insert(page, `<div style="height: 3000px"></div>
    <slick-carousel id="lazy" loading="lazy" lazy-margin="100px">${slides}</slick-carousel>
    <div style="height: 3000px"></div>
    <slick-carousel id="forced" loading="lazy">${slides}</slick-carousel>`);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect((await instanceState(page, "#lazy")).created).toBe(false);
  expect((await instanceState(page, "#forced")).created).toBe(false);

  await page.locator("#lazy").scrollIntoViewIfNeeded();
  await expect(page.locator("#lazy")).toHaveClass(/slick-initialized/);
  expect((await instanceState(page, "#forced")).created).toBe(false);

  const activated = await page.locator("#forced").evaluate(async (element) => {
    const carousel = element as HTMLElementTagNameMap["slick-carousel"];
    const slick = await carousel.activate();
    return slick === (await carousel.activate()) && slick === carousel.slick;
  });
  expect(activated).toBe(true);
});

test("a lazy asNavFor partner is activated with the carousel that links to it", async ({ page }) => {
  await define(page);
  await insert(page, `
    <slick-carousel id="main" options='{"asNavFor": "#thumbs", "speed": 0}'>${slides}</slick-carousel>
    <div style="height: 3000px"></div>
    <slick-carousel id="thumbs" loading="lazy" options='{"asNavFor": "#main", "speed": 0}'>${slides}</slick-carousel>`);
  await expect(page.locator("#thumbs")).toHaveClass(/slick-initialized/);
  await page.evaluate(() => document.querySelector("slick-carousel")!.slick!.goTo(2));
  await expect(page.locator("#thumbs .slick-current")).toHaveAttribute("data-slick-index", "2");
});

test("removing the element destroys the carousel; moving it keeps the carousel", async ({ page }) => {
  await define(page);
  await insert(page, `<div id="a"></div><div id="b"></div>`);
  await insert(page, `<slick-carousel id="el" options='{"speed": 0}'>${slides}</slick-carousel>`, "#a");
  const result = await page.evaluate(async () => {
    const nextTask = () => new Promise((resolve) => setTimeout(resolve));
    const element = document.querySelector("slick-carousel")!;
    const first = await element.ready;
    document.querySelector("#b")!.append(element);
    await nextTask();
    const moved = element.slick === first && !first.destroyed;

    // Still one task, with microtasks in between.
    element.remove();
    await Promise.resolve();
    document.querySelector("#a")!.append(element);
    await nextTask();
    const movedAcrossMicrotasks = element.slick === first && !first.destroyed;

    element.remove();
    await nextTask();
    const destroyed = first.destroyed && element.slick === undefined &&
      !element.classList.contains("slick-initialized") && element.children.length === 3;

    const pending = element.ready;
    document.body.append(element);
    const second = await pending;
    return { moved, movedAcrossMicrotasks, destroyed, recreated: second !== first && !second.destroyed };
  });
  expect(result).toEqual({ moved: true, movedAcrossMicrotasks: true, destroyed: true, recreated: true });
});

test("the element suspends at an unslick breakpoint by default and resumes", async ({ page }) => {
  await define(page);
  await insert(page, `<slick-carousel id="el"
    options='{"speed": 0, "responsive": [{"breakpoint": 768, "settings": "unslick"}]}'>${slides}</slick-carousel>
    <slick-carousel id="final"
    options='{"speed": 0, "reslick": false, "responsive": [{"breakpoint": 768, "settings": "unslick"}]}'>${slides}</slick-carousel>`);
  await expect(page.locator("#final")).toHaveClass(/slick-initialized/);
  await page.setViewportSize({ width: 500, height: 600 });
  await expect.poll(async () => (await instanceState(page, "#el")).suspended).toBe(true);
  await expect.poll(async () => (await instanceState(page, "#final")).created).toBe(false);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect(page.locator("#el")).toHaveClass(/slick-initialized/);
  await expect(page.locator("#final")).not.toHaveClass(/slick-initialized/);
});

test("an element defined while the parser is inside it waits for all its children", async ({ page }) => {
  await page.goto("/__stream/element");
  await expect(page.locator("#streamed")).toHaveClass(/slick-initialized/);
  // Otherwise the page didn't exercise the case.
  expect(await page.evaluate(() => (window as { definedWhileLoading?: boolean }).definedWhileLoading)).toBe(true);
  expect(await instanceState(page, "#streamed")).toMatchObject({ slideCount: 3 });
});

test("a complete element starts while the rest of the page is still loading", async ({ page }) => {
  await page.goto("/__stream/element-early", { waitUntil: "commit" });
  const read = (name: "definedWhileLoading" | "startedWhileLoading") => page.evaluate(
    (name) => (window as { definedWhileLoading?: boolean; startedWhileLoading?: boolean })[name],
    name,
  ).catch(() => undefined);
  await expect.poll(() => read("startedWhileLoading")).toBe(true);
  expect(await read("definedWhileLoading")).toBe(true);
  expect(await instanceState(page, "#streamed")).toMatchObject({ slideCount: 3 });
});

test("a failed start is retried by activate() and by new options", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await define(page);
  // An invalid selector makes the Slick constructor throw.
  await insert(page, `<slick-carousel id="el" options='{"prevArrow": "[["}'>${slides}</slick-carousel>`);
  await expect.poll(() => errors.length).toBe(1);
  await page.locator("#el").evaluate((element) => {
    void (element as HTMLElementTagNameMap["slick-carousel"]).activate();
  });
  await expect.poll(() => errors.length).toBe(2);

  await page.locator("#el").evaluate((element) => element.setAttribute("options", '{"speed": 0}'));
  await expect(page.locator("#el")).toHaveClass(/slick-initialized/);
  expect(await page.locator("#el").evaluate(async (element) => {
    const carousel = element as HTMLElementTagNameMap["slick-carousel"];
    return (await carousel.ready) === carousel.slick;
  })).toBe(true);
});

test("options set while the carousel is constructed take effect", async ({ page }) => {
  await define(page);
  const result = await page.evaluate(async () => {
    const element = document.createElement("slick-carousel");
    element.innerHTML = '<div class="panel">A</div><div class="panel">B</div><div class="panel">C</div>';
    element.addEventListener("slick:init", () => {
      element.options = { slidesToShow: 2, speed: 0 };
    }, { once: true });
    document.body.append(element);
    const slick = await element.ready;
    return { current: slick === element.slick && !slick.destroyed, slidesToShow: slick.getOption("slidesToShow") };
  });
  expect(result).toEqual({ current: true, slidesToShow: 2 });
});

test("loop clones of a built nested element stay static copies", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await define(page);
  await insert(page, `<slick-carousel id="outer" options='{"speed": 0}'>
    <div class="panel"><slick-carousel id="inner" options='{"speed": 0}'>${slides}</slick-carousel></div>
    <div class="panel">2</div><div class="panel">3</div>
  </slick-carousel>`);
  await expect(page.locator("#inner")).toHaveClass(/slick-initialized/);
  // Rebuild the outer carousel, so its loop clones copy the built inner one.
  await page.locator("#outer").evaluate((element) => {
    (element as HTMLElementTagNameMap["slick-carousel"]).options = { speed: 0, slidesToShow: 1 };
  });
  await expect(page.locator("#outer .slick-cloned slick-carousel").first()).toHaveClass(/slick-initialized/);
  const copies = await page.evaluate(async () => {
    const path = "/dist/modern-slick.js";
    const Slick = (await import(path)).default;
    const clones = Array.from(document.querySelectorAll("#outer .slick-cloned slick-carousel"));
    return { count: clones.length, live: clones.filter((clone) => Slick.getInstance(clone)).length };
  });
  expect(copies.count).toBeGreaterThan(0);
  expect(copies.live).toBe(0);
  expect(errors).toEqual([]);
});

test("a subclass keeps its own callbacks and attributes", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const path = "/dist/element.js";
    const { SlickCarouselElement } = await import(path);
    class ThemedCarousel extends SlickCarouselElement {
      static observedAttributes = [...SlickCarouselElement.observedAttributes, "data-theme"];
      connections = 0;
      connectedCallback() {
        this.connections++;
        super.connectedCallback();
      }
    }
    customElements.define("themed-carousel", ThemedCarousel);
    const element = document.createElement("themed-carousel") as InstanceType<typeof ThemedCarousel>;
    element.innerHTML = '<div class="panel">A</div><div class="panel">B</div><div class="panel">C</div>';
    document.body.append(element);
    const first = await element.ready;
    element.setAttribute("data-theme", "dark");
    const keptOnUnrelated = element.slick === first;
    element.options = { speed: 0 };
    const second = await element.ready;
    return { keptOnUnrelated, rebuilt: second !== first, connections: element.connections };
  });
  expect(result).toEqual({ keptOnUnrelated: true, rebuilt: true, connections: 1 });
});

test("a second name registers its own class, and an existing foreign name throws", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const path = "/dist/element.js";
    const { defineSlickElement, SlickCarouselElement } = await import(path);
    const first = defineSlickElement();
    const again = defineSlickElement();
    const other = defineSlickElement("product-carousel");
    customElements.define("foreign-element", class extends HTMLElement {});
    let threw = false;
    try {
      defineSlickElement("foreign-element");
    } catch {
      threw = true;
    }
    return {
      idempotent: first === again,
      distinct: other !== first && other.prototype instanceof SlickCarouselElement,
      threw,
    };
  });
  expect(result).toEqual({ idempotent: true, distinct: true, threw: true });
});
