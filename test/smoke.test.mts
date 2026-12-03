/* eslint-disable */
/**
 * Smoke test for modern-slick.
 *
 * Verifies:
 *   1. ESM import works and exposes the same API surface.
 *   2. A basic carousel initialises, shows expected DOM structure.
 *   3. Public methods (next, prev, slickGoTo, getOption, setOption) work.
 *   4. Native events deliver object details and jQuery receives legacy arguments.
 *   5. The jQuery adapter only registers from the optional jquery entry.
 *   6. The core build supports lazyLoad.
 *   7. destroy() restores the original DOM.
 */

import { JSDOM } from "jsdom";
import { strict as assert } from "node:assert";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import type { SlickEventMap } from "../dist/modern-slick.js";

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
const { default: Slick } = await import("../dist/modern-slick.js");
assert.ok(Slick, "Slick is exported");
assert.ok(typeof Slick === "function", "Slick is a class");
assert.ok(Slick.defaults, "Slick.defaults exists");
assert.equal(Slick.defaults.slidesToShow, 1, "Default slidesToShow is 1");
console.log("  ✓ ESM bundle exports Slick class and defaults");

// --- Test 2: Initialize a carousel -------------------------------------
const el = dom.window.document.getElementById("carousel");
assert.ok(el);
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

// --- Test 4: Native event details -------------------------------------
let receivedSlick: InstanceType<typeof Slick> | null = null;
let receivedIndex = -1;
slick.on("afterChange", ({ slick, currentSlide }) => {
  receivedSlick = slick;
  receivedIndex = currentSlide;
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
console.log("  ✓ Native afterChange delivers the instance and current slide");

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

// JSDOM has no layout engine, but resolves explicit pixel widths.
responsive.style.width = "640px";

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
responsiveSlick.on("breakpoint", ({ breakpoint }) => breakpoints.push(breakpoint));
responsive.style.width = "480px";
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

responsive.style.width = "640px";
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

unslickable.style.width = "800px";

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

unslickable.addEventListener("slick:unslick", (ev) => {
  unslickEventFired = true;
  unslickEventBreakpoint = ev.detail.breakpoint;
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
unslickable.style.width = "480px";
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
type JqBoundHandler = { name: string; handler: (...args: any[]) => void };

const jqEventStore = new WeakMap<object, JqBoundHandler[]>();

function getJqHandlers(el: object): JqBoundHandler[] {
  let handlers = jqEventStore.get(el);
  if (!handlers) {
    handlers = [];
    jqEventStore.set(el, handlers);
  }
  return handlers;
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
jq.event = { special: { afterChange: { handle() {} } } };
const originalSpecial = jq.event.special.afterChange;
jq.fn.on = function (names: string, handler: (...args: any[]) => void) {
  for (let i = 0; i < this.length; i++) {
    for (const name of names.split(/\s+/)) {
      getJqHandlers(this[i]).push({ name, handler });
    }
  }
  return this;
};
jq.fn.trigger = function (type: string, args: unknown[] = []) {
  for (let i = 0; i < this.length; i++) {
    const el = this[i];
    const event = { type, target: el, currentTarget: el };
    for (const entry of getJqHandlers(el)) {
      // An unnamespaced jQuery trigger also matches namespaced handlers.
      if (entry.name.split(".")[0] === type) entry.handler.call(el, event, ...args);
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
assert.deepEqual(Object.keys(jq.event.special), ["afterChange"]);
assert.equal(jq.event.special.afterChange, originalSpecial);

// Use it via the jQuery plugin.
const $el = jq("#carousel");
const jqInitCalls: unknown[] = [];
$el.on("init.gallery", (_event: unknown, instance: unknown) => jqInitCalls.push(instance));
$el.slick({ slidesToShow: 1, infinite: true, waitForAnimate: false, speed: 0 });
assert.ok(
  el!.classList.contains("slick-initialized"),
  "slick init via $.fn.slick worked",
);
const jqSlick = el.slick;
assert.ok(jqSlick);
assert.equal(jqSlick.getCurrent(), 0, "instance attached to element");
assert.equal($el.slick("getSlick"), jqSlick);
assert.deepEqual(jqInitCalls, [jqSlick]);

const jqAfterChangeCalls: Array<{ slick: any; idx: number }> = [];
const jqBeforeChangeCalls: unknown[][] = [];
$el.on("beforeChange.gallery", (_event: unknown, ...args: unknown[]) => jqBeforeChangeCalls.push(args));
$el.on("afterChange.gallery", function (_event: any, slickInstance: any, idx: number) {
  jqAfterChangeCalls.push({ slick: slickInstance, idx });
});
let legacyDOMEvents = 0;
el!.addEventListener("afterChange", () => legacyDOMEvents++);

$el.slick("slickNext");
await new Promise((r) => dom.window.setTimeout(r, 50));
assert.equal(jqSlick.getCurrent(), 1, "method invocation via plugin works");
assert.deepEqual(jqBeforeChangeCalls, [[el!.slick, 0, 1]]);
assert.equal(legacyDOMEvents, 0, "legacy events only reach jQuery handlers");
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
const lazyEl = dom.window.document.createElement("div");
lazyEl.id = "lazy-carousel";
lazyEl.innerHTML = `
  <div><img data-lazy="https://example.com/lazy-1.png"></div>
  <div><img data-lazy="https://example.com/lazy-2.png"></div>
  <div><img data-lazy="https://example.com/lazy-3.png"></div>
`;
dom.window.document.body.appendChild(lazyEl);

let lazyLoadedSource = "";
let nativeLazyImage: HTMLImageElement | undefined;
lazyEl.addEventListener("slick:lazyLoaded", (event) => {
  lazyLoadedSource = event.detail.source;
  nativeLazyImage = event.detail.image;
});
const legacyLazyCalls = new Map<string, { slick: unknown; image: HTMLImageElement; source: string }>();
jq(lazyEl).on("lazyLoaded.gallery lazyLoadError.gallery",
  ({ type }: { type: string }, slick: unknown, image: { 0: HTMLImageElement; length: number }, source: string) => {
    assert.equal(Object.getPrototypeOf(image), jq.fn);
    assert.equal(image.length, 1);
    legacyLazyCalls.set(type, { slick, image: image[0], source });
  });

const lazySlick = new Slick(lazyEl, {
  lazyLoad: "ondemand",
  infinite: true,
  speed: 0,
  waitForAnimate: false,
});
assert.equal(Slick.getInstance(lazyEl), lazySlick);

// JSDOM does not fetch these images. Deliver the load event on the image
// whose source Slick assigned, as the browser would.
const [failedImage, ...loadedImages] = lazyEl.querySelectorAll<HTMLImageElement>("img[src]");
const failedSource = failedImage.getAttribute("data-lazy");
failedImage.dispatchEvent(new dom.window.Event("error"));
for (const image of loadedImages) image.dispatchEvent(new dom.window.Event("load"));

assert.match(
  lazyLoadedSource,
  /^https:\/\/example\.com\/lazy-[123]\.png$/,
  "core build emits lazyLoaded",
);
assert.deepEqual(legacyLazyCalls.get("lazyLoaded"), { slick: lazySlick, image: nativeLazyImage, source: lazyLoadedSource });
assert.deepEqual(legacyLazyCalls.get("lazyLoadError"), { slick: lazySlick, image: failedImage, source: failedSource });
const loadedLazyImage = nativeLazyImage;
assert.ok(loadedLazyImage, "core build loads lazy image sources");
assert.equal(
  loadedLazyImage?.hasAttribute("data-lazy"),
  false,
  "core build clears lazy attributes after load",
);
lazySlick.destroy();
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
delayed.addEventListener("slick:afterChange", () => changesAfterDestroy++);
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
let bridgeInitCalls = 0;
bridge.on("init.gallery", () => bridgeInitCalls++);
bridge.slick({ rows: 0, speed: 0 });
const bridgeInstance = (bridgeRoot as any).slick;
assert.equal(bridgeInstance.constructor, adapter.Slick);
bridge.slick({ rows: 0, speed: 0 });
assert.equal((bridgeRoot as any).slick, bridgeInstance);
assert.equal(bridgeInitCalls, 1, "registering the bridge again does not duplicate events");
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

console.log("  ✓ Lifecycle, RTL, short center, dots, nested clones and adapter registration");

// --- 4.0 factories ---------------------------------------------------
const instant = { rows: 0, speed: 0, infinite: false };
const factoryRoots = Array.from({ length: 3 }, () => makeCarousel(4));
factoryRoots.forEach(root => root.classList.add("factory-root"));
const firstFactory = Slick.init(factoryRoots[0], instant);
assert.equal(firstFactory.element, factoryRoots[0]);
assert.equal(Slick.getInstance(".factory-root"), firstFactory);
assert.equal(Slick.getOrCreateInstance(".factory-root", { slidesToShow: 3 }), firstFactory);
assert.equal(firstFactory.getOption("slidesToShow"), 1, "options apply only on creation");
assert.throws(() => new Slick(".factory-root"), /already initialized/);

class DerivedSlick extends Slick {}
assert.throws(() => DerivedSlick.getOrCreateInstance(factoryRoots[0]), /different class/);
const derived = DerivedSlick.getOrCreateInstance(factoryRoots[1], instant);
assert.ok(derived instanceof DerivedSlick);
assert.equal(DerivedSlick.getOrCreateInstance(factoryRoots[1]), derived);
assert.throws(() => Slick.getOrCreateInstance(factoryRoots[1]), /different class/);
derived.destroy();

const factoryResults = Slick.init(".factory-root", { ...instant, slidesToShow: 2 });
assert.deepEqual(factoryResults.map(instance => instance.element), factoryRoots);
assert.equal(factoryResults[0], firstFactory);
assert.equal(factoryResults[1].getOption("slidesToShow"), 2);
assert.deepEqual(Slick.init(document.querySelectorAll(".factory-root")), factoryResults);
assert.deepEqual(Slick.init(new Set(factoryRoots)), factoryResults);
assert.deepEqual(Slick.init({ 0: factoryRoots[0], length: 1 }), [firstFactory]);
assert.deepEqual(Slick.init(".no-such-carousel"), []);
assert.throws(() => Slick.init("["), { name: "SyntaxError" });
assert.throws(() => Slick.getOrCreateInstance(".no-such-carousel"), /target element not found/);
assert.throws(() => new Slick(".no-such-carousel"), /target element not found/);
firstFactory.destroy();
assert.equal(Slick.getInstance(".factory-root"), undefined, "lookup only checks the first match");
factoryResults.slice(1).forEach(instance => instance.destroy());

const liveRoots = Array.from({ length: 3 }, () => makeCarousel(2));
liveRoots.forEach(root => root.classList.add("live-factory-root"));
const live = document.getElementsByClassName("live-factory-root");
const liveResults = Slick.init(live, {
  ...instant,
  on: { init({ slick }) { slick.element.classList.remove("live-factory-root"); } },
});
assert.equal(live.length, 0);
assert.deepEqual(liveResults.map(instance => instance.element), liveRoots);
liveResults.forEach(instance => instance.destroy());
console.log("  ✓ Factories snapshot live collections, reuse roots and enforce class ownership");

// --- 4.0 event subscriptions -----------------------------------------
const handlerOuter = makeCarousel(2);
const handlerInner = makeCarousel(2);
handlerOuter.firstElementChild!.appendChild(handlerInner);
const lifecycleCalls: string[] = [];
const handlerOuterSlick = new Slick(handlerOuter, {
  ...instant,
  on: {
    setPosition({ slick }) {
      assert.equal(this, slick);
      lifecycleCalls.push("setPosition");
    },
    init({ slick }) {
      assert.equal(this, slick);
      assert.equal(handlerOuter.slick, slick);
      lifecycleCalls.push("init");
    },
    destroy() { lifecycleCalls.push("destroy"); },
  },
});
assert.equal(lifecycleCalls[0], "setPosition");
assert.equal(lifecycleCalls.at(-1), "init");
assert.equal(lifecycleCalls.filter(name => name === "init").length, 1);

let parentEvents = 0;
handlerOuter.addEventListener("slick:setPosition", (event) => {
  if (event.target !== handlerInner) return;
  assert.equal(event.detail.slick.element, handlerInner);
  assert.equal(event.bubbles, true);
  assert.equal(event.cancelable, false);
  event.preventDefault();
  assert.equal(event.defaultPrevented, false);
  parentEvents++;
});
let onceCalls = 0;
handlerOuterSlick.on("setPosition", function () {
  assert.equal(this, handlerOuterSlick);
  onceCalls++;
  this.setPosition();
}, { once: true });

const handlerInnerSlick = new Slick(handlerInner, instant);
assert.ok(parentEvents > 0, "nested DOM events bubble");
handlerOuter.dispatchEvent(new CustomEvent("slick:setPosition", { detail: { slick: handlerInnerSlick } }));
assert.equal(onceCalls, 0, "nested and foreign details do not consume once");
handlerOuterSlick.setPosition();
assert.equal(onceCalls, 1, "once detaches before the handler runs");
handlerInnerSlick.destroy();

const handlerSignal = new AbortController();
let signalCalls = 0;
handlerOuterSlick.on("setPosition", () => signalCalls++, { signal: handlerSignal.signal });
let unsubscribedCalls = 0;
const unsubscribe = handlerOuterSlick.on("setPosition", () => unsubscribedCalls++);
handlerOuterSlick.setPosition();
handlerSignal.abort();
unsubscribe();
unsubscribe();
handlerOuterSlick.on("setPosition", () => signalCalls++, { signal: handlerSignal.signal });
handlerOuterSlick.setPosition();
assert.equal(signalCalls, 1);
assert.equal(unsubscribedCalls, 1);

let removedCalls = 0;
const removed = () => removedCalls++;
handlerOuterSlick.on("setPosition", removed);
handlerOuterSlick.on("setPosition", removed);
handlerOuterSlick.off("setPosition", removed);
handlerOuterSlick.setPosition();
assert.equal(removedCalls, 1, "off(name, handler) removes one registration");
handlerOuterSlick.off("setPosition");
handlerOuterSlick.setPosition();
assert.equal(removedCalls, 1, "off(name) removes every handler of that name");
handlerOuterSlick.off();
handlerOuterSlick.on("destroy", () => lifecycleCalls.push("final destroy"));
let refreshedCalls = 0;
handlerOuterSlick.on("setPosition", () => refreshedCalls++);
handlerOuterSlick.refresh();
assert.ok(refreshedCalls > 0, "handlers survive refresh");
const callsBeforeDestroy = refreshedCalls;
handlerOuterSlick.destroy();
assert.equal(lifecycleCalls.at(-1), "final destroy");
assert.ok(!lifecycleCalls.includes("destroy"), "off() removed the constructor subscriptions");
handlerOuter.dispatchEvent(new CustomEvent("slick:destroy", { detail: { slick: handlerOuterSlick } }));
handlerOuter.dispatchEvent(new CustomEvent("slick:setPosition", { detail: { slick: handlerOuterSlick } }));
assert.equal(lifecycleCalls.filter(name => name === "final destroy").length, 1);
assert.equal(refreshedCalls, callsBeforeDestroy);
console.log("  ✓ Typed event details, nested isolation, subscriptions and destroy cleanup");

// --- 4.0 construction signal -----------------------------------------
const abortedRoot = makeCarousel(2);
const abortedMarkup = abortedRoot.outerHTML;
const abortedNodes = Array.from(abortedRoot.childNodes);
const abortedController = new AbortController();
abortedController.abort();
const abortedEvents: string[] = [];
const abortOptions = {
  ...instant,
  signal: abortedController.signal,
  on: {
    init() { abortedEvents.push("init"); },
    setPosition() { abortedEvents.push("setPosition"); },
    destroy() { abortedEvents.push("destroy"); },
  },
};
const abortedSlick = new Slick(abortedRoot, abortOptions);
assert.equal(abortedSlick.unslicked, true);
assert.equal(abortedRoot.outerHTML, abortedMarkup);
assert.deepEqual(Array.from(abortedRoot.childNodes), abortedNodes);
assert.equal(abortedEvents.length, 0);
assert.equal(Slick.getInstance(abortedRoot), undefined);
assert.equal(abortedRoot.slick, undefined);

for (const event of ["setPosition", "init"] as const) {
  const root = makeCarousel(3);
  const markup = root.outerHTML;
  const controller = new AbortController();
  const events: string[] = [];
  const instance = new Slick(root, {
    ...instant,
    signal: controller.signal,
    on: {
      ...(event === "setPosition" ? { init() { events.push("unexpected init"); } } : {}),
      [event]({ slick }: SlickEventMap[typeof event]) {
        events.push(event);
        slick.next();
        controller.abort();
        assert.equal(slick.unslicked, false, "teardown waits for setup to unwind");
      },
      afterChange() { events.push("unexpected change"); },
      destroy() { events.push("destroy"); },
    },
  });
  assert.deepEqual(events, [event, "destroy"]);
  assert.equal(instance.unslicked, true);
  assert.equal(root.outerHTML, markup);
  assert.equal(Slick.getInstance(root), undefined);
}

const signalRoot = makeCarousel(3);
signalRoot.setAttribute("data-slick", '{"on":{"init":"ignored"},"signal":{"aborted":true}}');
const controller = new AbortController();
const breakpointOptions = {
  slidesToShow: 2,
  signal: abortedController.signal,
  on: { init() { abortedEvents.push("responsive init"); } },
};
const abortCalls: string[] = [];
const signalInstance = new Slick(signalRoot, {
  ...instant,
  signal: controller.signal,
  on: { destroy() { abortCalls.push("destroy"); } },
  responsive: [{ breakpoint: 99999, settings: breakpointOptions }],
});
assert.equal(signalInstance.unslicked, false);
assert.deepEqual(abortedEvents, []);
assert.equal(signalInstance.getOption("slidesToShow"), 2);
assert.equal(signalInstance.getOption("on"), undefined);
assert.equal(signalInstance.getOption("signal"), undefined);
assert.deepEqual(signalInstance.getOption("responsive"), [
  { breakpoint: 99999, settings: { slidesToShow: 2 } },
]);
assert.equal(breakpointOptions.signal, abortedController.signal);
assert.ok(breakpointOptions.on.init);
controller.abort();
assert.equal(signalInstance.unslicked, true);
assert.deepEqual(abortCalls, ["destroy"]);
assert.equal(Slick.getInstance(signalRoot), undefined);
signalRoot.dispatchEvent(new CustomEvent("slick:destroy", { detail: { slick: signalInstance } }));
assert.deepEqual(abortCalls, ["destroy"], "the on option is removed after destroy");

let destroyCalls = 0;
class DestroyTrackingSlick extends Slick {
  override destroy() {
    destroyCalls++;
    super.destroy();
  }
}
const explicitController = new AbortController();
const explicit = new DestroyTrackingSlick(signalRoot, { ...instant, signal: explicitController.signal });
explicit.destroy();
explicitController.abort();
assert.equal(destroyCalls, 1, "explicit destroy removes the abort listener");

const rollbackController = new AbortController();
assert.throws(() => new DestroyTrackingSlick(signalRoot, {
  ...instant, signal: rollbackController.signal, dots: true,
  customPaging() { throw new Error("Paging failed"); },
}), /Paging failed/);
rollbackController.abort();
assert.equal(destroyCalls, 1, "failed setup also removes the abort listener");
assert.equal(Slick.getInstance(signalRoot), undefined);
console.log("  ✓ Abort before, during and after setup, explicit cleanup and lifecycle option filtering");

console.log("\nAll smoke tests passed ✅");
