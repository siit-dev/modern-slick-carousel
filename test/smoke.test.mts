/* eslint-disable */
/**
 * Smoke test for modern-slick.
 *
 * Verifies:
 *   1. ESM import works and exposes the same API surface.
 *   2. A basic carousel initialises, shows expected DOM structure.
 *   3. Public methods (next, prev, slickGoTo, getOption, setOption) work.
 *   4. Events fire with the legacy `(event, slick, ...args)` signature.
 *   5. The jQuery adapter only registers from the optional jquery entry.
 *   6. The core build supports lazyLoad.
 *   7. destroy() restores the original DOM.
 */

import { JSDOM } from "jsdom";
import { strict as assert } from "node:assert";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Set up a DOM and globals before importing the bundle.
const dom = new JSDOM(
  `<!doctype html><html><body>
    <div id="carousel">
      <div>slide 1</div>
      <div>slide 2</div>
      <div>slide 3</div>
      <div>slide 4</div>
      <div>slide 5</div>
    </div>
  </body></html>`,
  { url: "http://localhost/", pretendToBeVisual: true },
);

(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).Element = dom.window.Element;
(globalThis as any).HTMLElement = dom.window.HTMLElement;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).Event = dom.window.Event;
(globalThis as any).CustomEvent = dom.window.CustomEvent;
(globalThis as any).DocumentFragment = dom.window.DocumentFragment;
(globalThis as any).AbortController = dom.window.AbortController;
(globalThis as any).getComputedStyle = dom.window.getComputedStyle;
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
(globalThis as any).requestAnimationFrame = (cb: any) =>
  dom.window.setTimeout(() => cb(performance.now()), 0);

// --- Test 1: Import the built bundle -----------------------------------
const bundle = await import(
  pathToFileURL(path.resolve(__dirname, "../dist/modern-slick.js")).href
);
const Slick = bundle.default || bundle.Slick;
assert.ok(Slick, "Slick is exported");
assert.ok(typeof Slick === "function", "Slick is a class");
assert.ok(Slick.defaults, "Slick.defaults exists");
assert.equal(Slick.defaults.slidesToShow, 1, "Default slidesToShow is 1");
console.log("  ✓ ESM bundle exports Slick class and defaults");

// --- Test 2: Initialize a carousel -------------------------------------
const el = dom.window.document.getElementById("carousel");
const slick = new Slick(el, {
  slidesToShow: 1,
  slidesToScroll: 1,
  infinite: true,
  arrows: true,
  dots: true,
  waitForAnimate: false,
  speed: 0,
});
assert.equal(Slick.getInstance(el), slick);
assert.equal(Slick.getInstance(null), undefined);
assert.equal(Slick.getInstance(undefined), undefined);
assert.ok(
  el!.classList.contains("slick-initialized"),
  "slick-initialized class added",
);
assert.ok(el!.classList.contains("slick-slider"), "slick-slider class added");
assert.ok(el!.querySelector(".slick-list"), ".slick-list element built");
assert.ok(el!.querySelector(".slick-track"), ".slick-track element built");
assert.equal(
  el!.querySelectorAll(".slick-slide").length >= 5,
  true,
  "slides exist",
);
assert.ok(el!.querySelector(".slick-prev"), "prev arrow built");
assert.ok(el!.querySelector(".slick-next"), "next arrow built");
assert.ok(el!.querySelector(".slick-dots"), "dots container built");
console.log("  ✓ Carousel initialised, expected DOM scaffolding present");

// --- Test 3: Public API -------------------------------------------------
assert.equal(slick.getCurrent(), 0, "starts at slide 0");
assert.equal(slick.slickCurrentSlide(), 0, "slickCurrentSlide alias works");
slick.slickNext();
assert.equal(slick.getCurrent(), 1, "next moves to slide 1");
slick.slickPrev();
assert.equal(slick.getCurrent(), 0, "prev returns to slide 0");
slick.slickGoTo(3);
assert.equal(slick.getCurrent(), 3, "goTo(3) lands on slide 3");
assert.equal(slick.slickGetOption("slidesToShow"), 1, "getOption works");
slick.slickSetOption("slidesToShow", 2, false);
assert.equal(slick.getOption("slidesToShow"), 2, "setOption updates option");
console.log("  ✓ next/prev/goTo/get/setOption work");

// --- Test 3b: data-slick attribute overrides JS settings ---------------
// jQuery slick merges options as $.extend({}, defaults, settings, dataSettings),
// so the data-slick attribute wins over the settings object. This keeps the
// common "shared JS config + per-element data-slick override" pattern working.
const dataSlickEl = dom.window.document.createElement("div");
dataSlickEl.id = "data-slick-precedence";
dataSlickEl.setAttribute("data-slick", '{"slidesToShow":3}');
for (let index = 1; index <= 6; index += 1) {
  const slide = dom.window.document.createElement("div");
  slide.textContent = `dp ${index}`;
  dataSlickEl.appendChild(slide);
}
dom.window.document.body.appendChild(dataSlickEl);
const dataSlick = new Slick(dataSlickEl, {
  slidesToShow: 1,
  speed: 0,
  waitForAnimate: false,
});
assert.equal(
  dataSlick.getOption("slidesToShow"),
  3,
  "data-slick attribute overrides the JS settings object",
);
dataSlick.destroy();
console.log("  ✓ data-slick attribute overrides JS settings");

// --- Test 4: Events with legacy signature ------------------------------
let receivedSlick: any = null;
let receivedIndex = -1;
slick.on("afterChange", function (_evt: any, slickInstance: any, idx: number) {
  receivedSlick = slickInstance;
  receivedIndex = idx;
});
slick.slickGoTo(2);
// With waitForAnimate=false and speed=0, postSlide still runs through a
// setTimeout chain in animateSlide → wait one event-loop turn for the
// afterChange event to fire.
await new Promise((r) => dom.window.setTimeout(r, 50));
assert.equal(
  receivedSlick,
  slick,
  "afterChange handler received slick instance",
);
assert.equal(receivedIndex, 2, "afterChange handler received slide index");
console.log("  ✓ Events fire with legacy (event, slick, idx) signature");

// --- Test 4b: Focus never remains in an aria-hidden slide -------------
const focusedSlideBeforeChange = el!.querySelector(
  '.slick-slide[data-slick-index="2"]',
) as HTMLDivElement | null;
assert.ok(focusedSlideBeforeChange, "current slide is available to focus");
focusedSlideBeforeChange!.setAttribute("tabindex", "0");
focusedSlideBeforeChange!.focus();
assert.equal(
  dom.window.document.activeElement,
  focusedSlideBeforeChange,
  "slide took focus before change",
);
slick.slickNext();
await new Promise((r) => dom.window.setTimeout(r, 50));
const focusedAfterChange = dom.window.document.activeElement as Element | null;
assert.equal(
  focusedAfterChange?.closest('[aria-hidden="true"]') ?? null,
  null,
  "focus is not retained inside an aria-hidden slide after change",
);
console.log("  ✓ Slide changes do not leave focus inside aria-hidden slides");

// --- Test 4c: focusOnChange moves focus to the active slide -----------
const focusCarousel = dom.window.document.createElement("div");
focusCarousel.id = "focus-on-change";
for (let index = 1; index <= 4; index += 1) {
  const slide = dom.window.document.createElement("div");
  slide.textContent = `focus ${index}`;
  focusCarousel.appendChild(slide);
}
dom.window.document.body.appendChild(focusCarousel);

const focusSlick = new Slick(focusCarousel, {
  focusOnChange: true,
  waitForAnimate: false,
  speed: 0,
});

focusSlick.slickGoTo(1);
await new Promise((r) => dom.window.setTimeout(r, 50));

const activeFocusSlide = focusCarousel.querySelector(
  '.slick-slide[data-slick-index="1"]',
) as HTMLElement | null;
assert.equal(
  dom.window.document.activeElement,
  activeFocusSlide,
  "focusOnChange focuses the active slide after navigation",
);

focusSlick.destroy();
console.log("  ✓ focusOnChange moves focus to the active slide");

// --- Test 5: destroy() restores DOM ------------------------------------
slick.destroy();
assert.equal(Slick.getInstance(el), undefined);
assert.equal(
  el!.classList.contains("slick-initialized"),
  false,
  "slick-initialized removed",
);
assert.equal(
  el!.classList.contains("slick-slider"),
  false,
  "slick-slider removed",
);
assert.equal(el!.querySelector(".slick-list"), null, "slick-list removed");
console.log("  ✓ destroy() restores original DOM");

// --- Test 5b: grid mode builds rows and restores original slides -------
const grid = dom.window.document.createElement("div");
grid.id = "grid";
for (let index = 1; index <= 6; index += 1) {
  const slide = dom.window.document.createElement("div");
  slide.textContent = `grid ${index}`;
  grid.appendChild(slide);
}
dom.window.document.body.appendChild(grid);

const gridSlick = new Slick(grid, {
  rows: 2,
  slidesPerRow: 2,
  infinite: false,
  arrows: false,
  dots: false,
  waitForAnimate: false,
  speed: 0,
});

assert.equal(gridSlick.slideCount, 2, "grid mode groups slides into sections");
const gridLeaves = Array.from(
  grid.querySelectorAll<HTMLElement>(".slick-slide > div > div"),
);
assert.equal(
  gridLeaves.length,
  6,
  "grid mode keeps all original slides inside rows",
);
gridLeaves.forEach((leaf) => {
  assert.equal(leaf.style.width, "50%", "grid leaf width matches slidesPerRow");
  assert.equal(
    leaf.style.display,
    "inline-block",
    "grid leaf display remains inline-block",
  );
});

gridSlick.destroy();

assert.deepEqual(
  Array.from(grid.children, (child) => child.textContent),
  ["grid 1", "grid 2", "grid 3", "grid 4", "grid 5", "grid 6"],
  "grid destroy restores original slide order",
);
assert.equal(
  grid.querySelector(".slick-list"),
  null,
  "grid destroy removes wrappers",
);
console.log("  ✓ Grid mode builds rows and destroy() restores original slides");

// --- Test 5c: responsive slider-width breakpoints apply and reset ------
const responsive = dom.window.document.createElement("div");
responsive.id = "responsive";
for (let index = 1; index <= 4; index += 1) {
  const slide = dom.window.document.createElement("div");
  slide.textContent = `responsive ${index}`;
  responsive.appendChild(slide);
}
dom.window.document.body.appendChild(responsive);

let responsiveWidth = 640;
responsive.getBoundingClientRect = () =>
  ({
    width: responsiveWidth,
    height: 120,
    top: 0,
    left: 0,
    right: responsiveWidth,
    bottom: 120,
    x: 0,
    y: 0,
    toJSON() {
      return this;
    },
  }) as DOMRect;

const responsiveSlick = new Slick(responsive, {
  slidesToShow: 3,
  infinite: false,
  arrows: false,
  dots: false,
  respondTo: "slider",
  responsive: [{ breakpoint: 500, settings: { slidesToShow: 1 } }],
  waitForAnimate: false,
  speed: 0,
});

assert.equal(
  responsiveSlick.getOption("slidesToShow"),
  3,
  "responsive base settings are active above breakpoint",
);
const breakpoints: Array<number | null> = [];
responsiveSlick.on("breakpoint", (_event, _slick, breakpoint) => breakpoints.push(breakpoint));
responsiveWidth = 480;
dom.window.dispatchEvent(new dom.window.Event("orientationchange"));
assert.equal(
  breakpoints.at(-1),
  500,
  "responsive slider breakpoint activates below threshold",
);
assert.equal(
  responsiveSlick.getOption("slidesToShow"),
  1,
  "responsive settings apply when slider width shrinks",
);

responsiveWidth = 640;
dom.window.dispatchEvent(new dom.window.Event("orientationchange"));
assert.equal(
  breakpoints.at(-1),
  null,
  "responsive breakpoint clears when slider width grows again",
);
assert.equal(
  responsiveSlick.getOption("slidesToShow"),
  3,
  "responsive settings reset to original when width grows",
);

responsiveSlick.destroy();
console.log("  ✓ Slider-width responsive breakpoints apply and reset");

// --- Test 5d: responsive "unslick" setting destroys slider at breakpoint ---
const unslickable = dom.window.document.createElement("div");
unslickable.id = "unslickable";
for (let index = 1; index <= 4; index += 1) {
  const slide = dom.window.document.createElement("div");
  slide.textContent = `unslickable ${index}`;
  unslickable.appendChild(slide);
}
dom.window.document.body.appendChild(unslickable);

let unslickableWidth = 800;
unslickable.getBoundingClientRect = () =>
  ({
    width: unslickableWidth,
    height: 120,
    top: 0,
    left: 0,
    right: unslickableWidth,
    bottom: 120,
    x: 0,
    y: 0,
    toJSON() {
      return this;
    },
  }) as DOMRect;

let unslickEventFired = false;
let unslickEventBreakpoint: number | null = null;

const unslickableSlick = new Slick(unslickable, {
  slidesToShow: 3,
  infinite: false,
  arrows: false,
  dots: false,
  respondTo: "slider",
  responsive: [{ breakpoint: 600, settings: "unslick" }],
  waitForAnimate: false,
  speed: 0,
});

unslickable.addEventListener("unslick", (ev: Event) => {
  unslickEventFired = true;
  unslickEventBreakpoint = ((ev as CustomEvent).detail as any[])?.[1] ?? null;
});

assert.equal(
  unslickableSlick.unslicked,
  false,
  "responsive unslick: slider starts initialized",
);
assert.ok(
  unslickable.classList.contains("slick-initialized"),
  "responsive unslick: has slick-initialized class before breakpoint",
);

// shrink below breakpoint → unslick fires
unslickableWidth = 480;
dom.window.dispatchEvent(new dom.window.Event("orientationchange"));

assert.equal(
  unslickableSlick.unslicked,
  true,
  "responsive unslick: slider is destroyed after breakpoint",
);
assert.equal(Slick.getInstance(unslickable), undefined);
assert.ok(
  !unslickable.classList.contains("slick-initialized"),
  "responsive unslick: slick-initialized removed after unslick",
);
assert.ok(
  unslickEventFired,
  "responsive unslick: unslick event was fired on the element",
);
assert.equal(
  unslickEventBreakpoint,
  600,
  "responsive unslick: event detail[1] carries the triggering breakpoint number",
);

console.log("  ✓ Responsive 'unslick' setting destroys slider at breakpoint");

// --- Test 6: jQuery plugin stays opt-in --------------------------------
// Lightweight stub: jQuery-like minimum surface.
type JqBoundHandler = {
  type: string;
  handler: (...args: any[]) => any;
  wrapped: (event: any) => any;
};

const jqEventStore = new WeakMap<object, JqBoundHandler[]>();

function getJqHandlers(el: object): JqBoundHandler[] {
  let handlers = jqEventStore.get(el);
  if (!handlers) {
    handlers = [];
    jqEventStore.set(el, handlers);
  }
  return handlers;
}

function dispatchJqHandler(
  el: any,
  type: string,
  handler: (...args: any[]) => any,
  event: any,
  args: any[],
  originalEvent?: any,
): any {
  const jqEvent = {
    type,
    target: event?.target ?? el,
    currentTarget: el,
    originalEvent,
    handleObj: { handler },
    preventDefault: event?.preventDefault?.bind(event) ?? (() => {}),
    stopPropagation: event?.stopPropagation?.bind(event) ?? (() => {}),
  };
  const specialHandle = jq.event.special[type]?.handle;

  if (typeof specialHandle === "function") {
    return specialHandle.apply(el, [jqEvent].concat(args));
  }

  return handler.apply(el, [jqEvent].concat(args));
}

const jq: any = function (selOrEl: any) {
  const els: any[] = [];
  if (typeof selOrEl === "string") {
    dom.window.document.querySelectorAll(selOrEl).forEach((n) => els.push(n));
  } else if (selOrEl) {
    els.push(selOrEl);
  }
  const obj: any = Object.create(jq.fn);
  for (let i = 0; i < els.length; i++) obj[i] = els[i];
  obj.length = els.length;
  return obj;
};
jq.fn = {};
jq.event = { special: {} };
jq.fn.on = function (types: string, handler: (...args: any[]) => any) {
  const eventTypes = types.split(/\s+/).filter(Boolean);
  for (let i = 0; i < this.length; i++) {
    const el = this[i];
    const handlers = getJqHandlers(el);
    for (const type of eventTypes) {
      const wrapped = (event: any) =>
        dispatchJqHandler(el, type, handler, event, [], event);
      handlers.push({ type, handler, wrapped });
      el.addEventListener(type, wrapped);
    }
  }
  return this;
};
jq.fn.trigger = function (type: string, extras?: any[]) {
  const extraArgs = Array.isArray(extras)
    ? extras
    : extras !== undefined
      ? [extras]
      : [];
  for (let i = 0; i < this.length; i++) {
    const el = this[i];
    const event = {
      type,
      target: el,
      currentTarget: el,
      preventDefault() {},
      stopPropagation() {},
    };
    for (const entry of getJqHandlers(el)) {
      if (entry.type === type) {
        dispatchJqHandler(el, type, entry.handler, event, extraArgs);
      }
    }
  }
  return this;
};
(dom.window as any).jQuery = jq;
(dom.window as any).$ = jq;

const bundle2 = await import(
  pathToFileURL(path.resolve(__dirname, "../dist/modern-slick.js")).href +
    "?v=2"
);
void bundle2;
assert.equal(
  jq.fn.slick,
  undefined,
  "$.fn.slick is not auto-registered by the core bundle",
);

await import(
  pathToFileURL(path.resolve(__dirname, "../dist/jquery.js")).href + "?v=2"
);
assert.ok(typeof jq.fn.slick === "function", "$.fn.slick was auto-registered");

// Use it via the jQuery plugin.
const $el = jq("#carousel");
$el.slick({ slidesToShow: 1, infinite: true, waitForAnimate: false, speed: 0 });
assert.ok(
  el!.classList.contains("slick-initialized"),
  "slick init via $.fn.slick worked",
);
assert.equal(el!.slick.getCurrent(), 0, "instance attached to element");

const jqAfterChangeCalls: Array<{ slick: any; idx: number }> = [];
$el.on("afterChange", function (_event: any, slickInstance: any, idx: number) {
  jqAfterChangeCalls.push({ slick: slickInstance, idx });
});

$el.slick("slickNext");
await new Promise((r) => dom.window.setTimeout(r, 50));
assert.equal(el!.slick.getCurrent(), 1, "method invocation via plugin works");
assert.equal(
  jqAfterChangeCalls.length,
  1,
  "jQuery afterChange handler fired once",
);
assert.equal(
  jqAfterChangeCalls[0]?.slick,
  el!.slick,
  "jQuery afterChange handler received slick instance",
);
assert.equal(
  jqAfterChangeCalls[0]?.idx,
  1,
  "jQuery afterChange handler received current slide",
);
$el.slick("unslick");
assert.equal(
  el!.classList.contains("slick-initialized"),
  false,
  "unslick via plugin works",
);
console.log("  ✓ $.fn.slick adapter works (init + methods + event args)");

// --- Test 7: core bundle lazyLoad ------------------------------
const originalCreateElement = dom.window.document.createElement.bind(
  dom.window.document,
);
(dom.window.document as any).createElement = ((
  tagName: string,
  options?: ElementCreationOptions,
) => {
  if (String(tagName).toLowerCase() === "img") {
    let srcValue = "";
    return {
      onload: null,
      onerror: null,
      set src(value: string) {
        srcValue = value;
        dom.window.setTimeout(() => this.onload && this.onload(), 0);
      },
      get src() {
        return srcValue;
      },
    } as any;
  }

  return originalCreateElement(tagName as any, options as any);
}) as any;

const lazyEl = dom.window.document.createElement("div");
lazyEl.id = "lazy-carousel";
lazyEl.innerHTML = `
  <div><img data-lazy="https://example.com/lazy-1.png"></div>
  <div><img data-lazy="https://example.com/lazy-2.png"></div>
  <div><img data-lazy="https://example.com/lazy-3.png"></div>
`;
dom.window.document.body.appendChild(lazyEl);

let lazyLoadedSource = "";
lazyEl.addEventListener("lazyLoaded", (event: any) => {
  lazyLoadedSource = event.detail?.[2] || "";
});

const lazySlick = new Slick(lazyEl, {
  lazyLoad: "ondemand",
  infinite: true,
  speed: 0,
  waitForAnimate: false,
});
assert.equal(Slick.getInstance(lazyEl), lazySlick);

await new Promise((r) => dom.window.setTimeout(r, 400));

assert.match(
  lazyLoadedSource,
  /^https:\/\/example\.com\/lazy-[123]\.png$/,
  "core build emits lazyLoaded",
);
const loadedLazyImage = lazyEl.querySelector("img[src]");
assert.ok(loadedLazyImage, "core build loads lazy image sources");
assert.equal(
  loadedLazyImage?.hasAttribute("data-lazy"),
  false,
  "core build clears lazy attributes after load",
);
lazySlick.destroy();
(dom.window.document as any).createElement = originalCreateElement;
console.log("  ✓ core bundle lazyLoad path works");

// --- Compatibility regressions ----------------------------------------
function makeCarousel(count: number): HTMLElement {
  const root = document.createElement("div");
  for (let i = 0; i < count; i++) {
    const slide = document.createElement("div");
    slide.textContent = String(i);
    root.appendChild(slide);
  }
  document.body.appendChild(root);
  return root;
}

const shortCenter = makeCarousel(2);
const shortSlick = new Slick(shortCenter, {
  rows: 0, centerMode: true, slidesToShow: 3, speed: 0,
});
assert.equal(shortSlick.getOption("slidesToShow"), 3);
assert.equal(shortCenter.querySelectorAll(".slick-active").length, 2);
assert.equal(shortCenter.querySelectorAll('[aria-hidden="true"]').length, 0);
shortSlick.destroy();

const empty = makeCarousel(0);
const emptySlick = new Slick(empty, { rows: 0, centerMode: true });
emptySlick.destroy();
assert.equal(empty.children.length, 0);
emptySlick.destroy();

const rtl = makeCarousel(4);
rtl.setAttribute("dir", "ltr");
const rtlSlick = new Slick(rtl, { rows: 0, rtl: true, variableWidth: true });
assert.equal(rtl.getAttribute("dir"), "rtl");
rtlSlick.destroy();
assert.equal(rtl.getAttribute("dir"), "ltr");

const dotsRoot = makeCarousel(6);
const dotsSlick = new Slick(dotsRoot, {
  rows: 0, slidesToShow: 2, slidesToScroll: 2, infinite: false, dots: true, speed: 0,
});
dotsSlick.slickGoTo(2);
assert.equal(dotsRoot.querySelector(".slick-dots .slick-active button")?.getAttribute("aria-selected"), "true");
assert.equal(dotsRoot.querySelector(".slick-dots .slick-active button")?.getAttribute("aria-label"), "2 / 3");
dotsSlick.destroy();

const responsiveRoot = makeCarousel(3);
const originalChildren = Array.from(responsiveRoot.children);
originalChildren[0].setAttribute("style", "color: red");
const immediatelyUnslicked = new Slick(responsiveRoot, {
  rows: 1, autoplay: true, mobileFirst: true,
  responsive: [{ breakpoint: 0, settings: "unslick" }],
});
assert.equal(immediatelyUnslicked.unslicked, true);
assert.equal(Slick.getInstance(responsiveRoot), undefined);
assert.deepEqual(Array.from(responsiveRoot.children), originalChildren);
assert.equal(originalChildren[0].getAttribute("style"), "color: red");

const outer = makeCarousel(2);
const nested = makeCarousel(3);
outer.firstElementChild!.appendChild(nested);
const outerSlick = new Slick(outer, { rows: 0, infinite: false, speed: 0 });
const nestedSlick = new Slick(nested, { rows: 0, infinite: true, speed: 0 });
assert.equal(Slick.getInstance(outer), outerSlick);
assert.equal(Slick.getInstance(nested), nestedSlick);
const nestedClones = nested.querySelectorAll(".slick-cloned").length;
outerSlick.slickNext();
outerSlick.destroy();
assert.equal(Slick.getInstance(outer), undefined);
assert.equal(Slick.getInstance(nested), nestedSlick);
assert.equal(nested.querySelectorAll(".slick-cloned").length, nestedClones);
nestedSlick.destroy();
const replacementSlick = new Slick(outer, { rows: 0, speed: 0 });
assert.notEqual(replacementSlick, outerSlick);
assert.equal(Slick.getInstance(outer), replacementSlick);
replacementSlick.refresh();
assert.equal(Slick.getInstance(outer), replacementSlick);
replacementSlick.unslick();
assert.equal(Slick.getInstance(outer), undefined);

const delayed = makeCarousel(3);
const delayedSlick = new Slick(delayed, { rows: 0, speed: 50 });
let changesAfterDestroy = 0;
delayed.addEventListener("afterChange", () => changesAfterDestroy++);
delayedSlick.slickNext();
delayedSlick.destroy();
await new Promise((resolve) => setTimeout(resolve, 100));
assert.equal(changesAfterDestroy, 0);

const adapter = await import(
  pathToFileURL(path.resolve(__dirname, "../dist/jquery.js")).href + "?v=2"
);
const placeholder = () => undefined;
jq.fn.slick = placeholder;
assert.equal(adapter.registerJQueryPlugin(jq), false);
assert.equal(jq.fn.slick, placeholder);
assert.equal(adapter.registerJQueryPlugin(jq, { replaceExisting: true }), true);
const bridgeRoot = makeCarousel(3);
const bridge = jq(bridgeRoot);
bridge.slick({ rows: 0, speed: 0 });
const bridgeInstance = (bridgeRoot as any).slick;
assert.equal(bridgeInstance.constructor, adapter.Slick);
bridge.slick({ rows: 0, speed: 0 });
assert.equal((bridgeRoot as any).slick, bridgeInstance);
bridge.slick("unslick");
assert.equal((bridgeRoot as any).slick, undefined, "teardown clears the legacy element.slick property");

const refreshRoot = makeCarousel(4);
const refreshSlick = new Slick(refreshRoot, { rows: 0, speed: 0 });
refreshSlick.setOption("slidesToShow", 2, true);
assert.equal(Slick.getInstance(refreshRoot), refreshSlick);
assert.equal((refreshRoot as any).slick, refreshSlick, "refresh keeps element.slick");
refreshSlick.destroy();
assert.equal((refreshRoot as any).slick, undefined);

const zeroCountRoot = makeCarousel(3);
const zeroCountSlick = new Slick(zeroCountRoot, { rows: 0, speed: 0, slidesToShow: 0, slidesToScroll: 0 });
zeroCountSlick.goTo(1, true);
assert.equal(zeroCountSlick.currentSlide, 1, "non-positive slide counts do not hang navigation");
zeroCountSlick.destroy();

const zeroDotsRoot = makeCarousel(4);
const zeroDotsSlick = new Slick(zeroDotsRoot, { rows: 0, speed: 0, dots: true, slidesToShow: 0, infinite: true });
assert.ok(zeroDotsRoot.querySelector(".slick-dots > li"), "dots render with a zero slidesToShow");
zeroDotsSlick.destroy();

const zeroBreakpointRoot = makeCarousel(4);
const zeroBreakpointSlick = new Slick(zeroBreakpointRoot, {
  rows: 0, speed: 0, mobileFirst: true,
  responsive: [{ breakpoint: 0, settings: { slidesToShow: 2 } }, { breakpoint: 99999, settings: { slidesToShow: 3 } }],
});
zeroBreakpointSlick.setOption("slidesToShow", 2, true);
zeroBreakpointSlick.setOption("slidesToShow", 2, true);
assert.equal(zeroBreakpointSlick.getOption("slidesToShow"), 2, "reinit retains the 0 breakpoint");
const originalWindowWidth = dom.window.innerWidth;
try {
  Object.defineProperty(dom.window, "innerWidth", { value: 100000, configurable: true });
  dom.window.dispatchEvent(new dom.window.Event("orientationchange"));
  assert.equal(zeroBreakpointSlick.getOption("slidesToShow"), 3, "switches to the larger breakpoint");
  Object.defineProperty(dom.window, "innerWidth", { value: originalWindowWidth, configurable: true });
  dom.window.dispatchEvent(new dom.window.Event("orientationchange"));
  assert.equal(zeroBreakpointSlick.getOption("slidesToShow"), 2, "switches back to the 0 breakpoint");
} finally {
  Object.defineProperty(dom.window, "innerWidth", { value: originalWindowWidth, configurable: true });
}
zeroBreakpointSlick.destroy();

const handlerOuter = makeCarousel(2);
const handlerInner = makeCarousel(2);
handlerOuter.firstElementChild!.appendChild(handlerInner);
const handlerOuterSlick = new Slick(handlerOuter, { rows: 0, speed: 0 });
let handlerThis: unknown = null;
handlerOuterSlick.on("setPosition", function (this: unknown) { handlerThis = this; });
const handlerInnerSlick = new Slick(handlerInner, { rows: 0, speed: 0 });
assert.equal(handlerThis, handlerOuter, "on() handlers run with the bound root as this, like jQuery");
handlerInnerSlick.destroy();
handlerOuterSlick.destroy();
console.log("  ✓ Lifecycle, RTL, short center, dots, nested clones and adapter registration");

console.log("\nAll smoke tests passed ✅");
