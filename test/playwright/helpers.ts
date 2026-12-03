// Keep the Slick 3.x constructor, method calls and event tuples here so the
// 4.0 API migration can update this adapter without rewriting the browser tests.
import type { Locator, Page } from "@playwright/test";
import type Slick from "../../dist/modern-slick.js";
import type { SlickEventMap, SlickOptions } from "../../dist/modern-slick.js";
import { installResourceTracker } from "./resource-tracker";

type Entry = "core" | "full";
type Handle = number;
type EventName = keyof SlickEventMap;
type ElementRef = { element: string };
const elementOptions = [
  "appendArrows",
  "appendDots",
  "prevArrow",
  "nextArrow",
] as const;
type ElementOption = (typeof elementOptions)[number];
type SerializableSettings = Partial<
  Omit<
    SlickOptions,
    ElementOption | "customPaging" | "onClone" | "asNavFor" | "responsive"
  >
> & { asNavFor?: string | null };
type MountOptions = SerializableSettings &
  Partial<Record<ElementOption, string | ElementRef>> & {
    customPaging?: "button" | "throw";
    responsive?:
      | { breakpoint: number; settings: SerializableSettings | "unslick" }[]
      | null;
  };

type RecordedEvent = {
  name: EventName;
  currentSlide?: number;
  nextSlide?: number;
  breakpoint?: number | null;
  direction?: string;
  source?: string;
};

type EventLog = { events: RecordedEvent[]; listening: Set<EventName> };
type BrowserHandle = EventLog & { instance: Slick };

declare global {
  interface Window {
    __slicks: Map<Handle, BrowserHandle>;
    __slickTest: ReturnType<typeof createHarness>;
    __slickResources?: ReturnType<typeof installResourceTracker>;
  }
}

function createHarness(elementOptions: readonly ElementOption[]) {
  window.__slicks = new Map();

  function resolveElement(ref: ElementRef): Element {
    const element = document.querySelector(ref.element);
    if (!element) throw new Error(`Fixture element not found: ${ref.element}`);
    return element;
  }

  function record(root: Element, log: EventLog, names: EventName[]) {
    for (const name of names) {
      if (log.listening.has(name)) continue;
      log.listening.add(name);
      root.addEventListener(name, (event) => {
        if (event.target !== root) return;
        const [, first, second] = (event as CustomEvent<unknown[]>).detail;
        const normalized: RecordedEvent = { name };
        switch (name) {
          case "beforeChange":
            normalized.currentSlide = first as number;
            normalized.nextSlide = second as number;
            break;
          case "afterChange":
            normalized.currentSlide = first as number;
            break;
          case "breakpoint":
          case "unslick":
            normalized.breakpoint = first as number | null | undefined;
            break;
          case "edge":
          case "swipe":
            normalized.direction = first as string;
            break;
          case "lazyLoaded":
          case "lazyLoadError":
            normalized.source = second as string;
            break;
        }
        log.events.push(normalized);
      });
    }
  }

  async function load(entry: Entry): Promise<typeof Slick> {
    const path = entry === "full" ? "/dist/full.js" : "/dist/modern-slick.js";
    return (await import(path)).default;
  }

  return {
    async mount(
      target: string,
      options: MountOptions,
      entry: Entry,
      events: EventName[],
    ) {
      const Constructor = await load(entry);
      if (target.trimStart().startsWith("<")) {
        const fixture = document.createElement("template");
        fixture.innerHTML = target.trim();
        const root = fixture.content.firstElementChild;
        if (!root || fixture.content.childElementCount !== 1) {
          throw new Error("Mount markup must contain exactly one root");
        }
        const id = root.id || `fixture-carousel-${window.__slicks.size}`;
        root.id = id;
        document.body.append(root);
        target = "#" + CSS.escape(id);
      }

      const root = document.querySelector(target);
      const { customPaging, ...settings } = options;
      const resolved = { ...settings } as Partial<SlickOptions>;
      for (const key of elementOptions) {
        const value = options[key];
        if (value && typeof value === "object")
          resolved[key] = resolveElement(value);
      }
      if (customPaging) {
        resolved.customPaging = (_instance, index) => {
          if (customPaging === "throw")
            throw new Error("Paging callback failed");
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = `Page ${index + 1}`;
          return button;
        };
      }

      const log: EventLog = { events: [], listening: new Set() };
      if (root) {
        window.__slickResources?.roots.add(root);
        record(root, log, events);
      }
      const instance = new Constructor(root ?? target, resolved);
      const id = window.__slicks.size;
      window.__slicks.set(id, { instance, ...log });
      return id;
    },
    async hasInstance(target: string, entry: Entry) {
      const Constructor = await load(entry);
      return (
        Constructor.getInstance(document.querySelector(target)) !== undefined
      );
    },
    setOption(
      id: Handle,
      key: keyof SlickOptions,
      value: unknown,
      refresh: boolean,
    ) {
      const resolved =
        value && typeof value === "object" && "element" in value
          ? resolveElement(value as ElementRef)
          : value;
      window.__slicks
        .get(id)!
        .instance.setOption(
          key,
          resolved as SlickOptions[keyof SlickOptions],
          refresh,
        );
    },
    recordEvents(id: Handle, names: EventName[]) {
      const handle = window.__slicks.get(id)!;
      record(handle.instance.element, handle, names);
    },
  };
}

export async function mount(
  page: Page,
  fixtureHtmlOrSelector: string,
  options: MountOptions = {},
  { entry = "core", events = [] }: { entry?: Entry; events?: EventName[] } = {},
): Promise<Handle> {
  await page.evaluate(
    `void (window.__slickTest ??= (${createHarness})(${JSON.stringify(elementOptions)}))`,
  );
  return page.evaluate(
    ({ target, options, entry, events }) =>
      window.__slickTest.mount(target, options, entry, events),
    { target: fixtureHtmlOrSelector, options, entry, events },
  );
}

export function hasInstance(page: Page, target: string, entry: Entry = "core") {
  return page.evaluate(
    ({ target, entry }) => window.__slickTest.hasInstance(target, entry),
    { target, entry },
  );
}

export function current(page: Page, id: Handle) {
  return page.evaluate(
    (id) => window.__slicks.get(id)!.instance.getCurrent(),
    id,
  );
}

export function next(page: Page, id: Handle) {
  return page.evaluate((id) => window.__slicks.get(id)!.instance.next(), id);
}

export function prev(page: Page, id: Handle) {
  return page.evaluate((id) => window.__slicks.get(id)!.instance.prev(), id);
}

export function goTo(page: Page, id: Handle, index: number) {
  return page.evaluate(
    ({ id, index }) => window.__slicks.get(id)!.instance.goTo(index),
    { id, index },
  );
}

export function pause(page: Page, id: Handle) {
  return page.evaluate((id) => window.__slicks.get(id)!.instance.pause(), id);
}

export function play(page: Page, id: Handle) {
  return page.evaluate((id) => window.__slicks.get(id)!.instance.play(), id);
}

export function destroy(page: Page, id: Handle) {
  return page.evaluate((id) => window.__slicks.get(id)!.instance.destroy(), id);
}

export function setPosition(page: Page, id: Handle) {
  return page.evaluate(
    (id) => window.__slicks.get(id)!.instance.setPosition(),
    id,
  );
}

export function getOption(
  page: Page,
  id: Handle,
  key: keyof SlickOptions | "polluted",
) {
  return page.evaluate(
    ({ id, key }) =>
      window.__slicks.get(id)!.instance.getOption(key as keyof SlickOptions),
    { id, key },
  );
}

export function setOption(
  page: Page,
  id: Handle,
  key: keyof SlickOptions,
  value: unknown,
  refresh: boolean,
) {
  return page.evaluate(
    ({ id, key, value, refresh }) =>
      window.__slickTest.setOption(id, key, value, refresh),
    { id, key, value, refresh },
  );
}

export function addSlide(page: Page, id: Handle, markup: string) {
  return page.evaluate(
    ({ id, markup }) => window.__slicks.get(id)!.instance.addSlide(markup),
    { id, markup },
  );
}

export function removeSlide(page: Page, id: Handle, index: number) {
  return page.evaluate(
    ({ id, index }) => window.__slicks.get(id)!.instance.removeSlide(index),
    { id, index },
  );
}

export function filterSlides(page: Page, id: Handle, selector: string) {
  return page.evaluate(
    ({ id, selector }) =>
      window.__slicks.get(id)!.instance.filterSlides(selector),
    { id, selector },
  );
}

export function unfilterSlides(page: Page, id: Handle) {
  return page.evaluate(
    (id) => window.__slicks.get(id)!.instance.unfilterSlides(),
    id,
  );
}

export function recordEvents(page: Page, id: Handle, names: EventName[]) {
  return page.evaluate(
    ({ id, names }) => window.__slickTest.recordEvents(id, names),
    { id, names },
  );
}

export function readEvents(page: Page, id: Handle) {
  return page.evaluate((id) => window.__slicks.get(id)!.events, id);
}

export async function listenerCounts(page: Page) {
  await page.addInitScript({
    content: `window.__slickResources = (${installResourceTracker})();`,
  });
  return (rootSelector?: string) =>
    page.evaluate((selector) => {
      const tracker = window.__slickResources!;
      const root = selector && document.querySelector(selector);
      if (root) tracker.roots.add(root);
      return tracker.read();
    }, rootSelector);
}

export function slideWidths(page: Page, rootSelector: string) {
  return page
    .locator(rootSelector)
    .locator(
      ":scope > .slick-list > .slick-track > .slick-slide:not(.slick-cloned)",
    )
    .evaluateAll((slides) =>
      slides.map((slide) => Number.parseFloat(getComputedStyle(slide).width)),
    );
}

export function trackOffset(page: Page, rootSelector: string) {
  return page
    .locator(rootSelector)
    .locator(":scope > .slick-list > .slick-track")
    .evaluate((track) => {
      const { transform, left } = getComputedStyle(track);
      const layoutOffset = Number.parseFloat(left) || 0;
      const translation =
        transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m41;
      return layoutOffset + translation;
    });
}

export function activeIndexes(page: Page, rootSelector: string) {
  return page
    .locator(rootSelector)
    .locator(
      ":scope > .slick-list > .slick-track > .slick-active:not(.slick-cloned)",
    )
    .evaluateAll((slides) =>
      slides.map((slide) => Number(slide.getAttribute("data-slick-index"))),
    );
}

export function ids(page: Page) {
  return page
    .locator("[id]")
    .evaluateAll((elements) => elements.map((element) => element.id));
}

export async function pauseClock(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(60_000);
}

export async function dragMouse(
  page: Page,
  list: Locator,
  distance: number,
  whileHeld?: () => Promise<void>,
) {
  const box = await list.boundingBox();
  if (!box) throw new Error("The drag target has no bounding box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.75;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + distance, y, { steps: 4 });
    await whileHeld?.();
  } finally {
    await page.mouse.up();
  }
}

export const fixture = "/test/playwright/fixtures/carousel.html";
export const tinyPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==",
  "base64",
);
