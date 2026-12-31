// Compile-only tests against the published declaration files.
import Slick, { type SlickEvent, type SlickOptions, type SlickEventMap } from "../dist/modern-slick";
import JQuerySlick, { registerJQueryPlugin } from "../dist/jquery";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2)
    ? true : false;
type Assert<T extends true> = T;

declare const root: HTMLElement;
const settings = {
  rows: 0,
  slidesToShow: 2,
  respectReducedMotion: false,
  responsive: [{ breakpoint: 768, settings: { slidesToShow: 1 } }],
} satisfies Partial<SlickOptions>;

const slick = new Slick(root, settings);
slick.setOption({
  scrollIndicator: true,
  scrollIndicatorPosition: "above",
  scrollIndicatorWidth: "var(--controls-width, 60%)",
  scrollIndicatorArrows: "around",
});
// @ts-expect-error overlay positions are left to custom CSS
slick.setOption("scrollIndicatorPosition", "overlay");
// @ts-expect-error widths include the CSS unit
slick.setOption("scrollIndicatorWidth", 60);
// @ts-expect-error start and end follow the reading direction
slick.setOption("scrollIndicatorArrows", "left");
const count = slick.getOption("slidesToShow");
type Count = Assert<Equal<typeof count, number>>;
const reducedMotion = slick.getOption("respectReducedMotion");
type ReducedMotion = Assert<Equal<typeof reducedMotion, boolean>>;
type Root = Assert<Equal<typeof slick.element, Element>>;
type Slides = Assert<Equal<typeof slick.slides, readonly HTMLElement[]>>;
type SlideCount = Assert<Equal<typeof slick.slideCount, number>>;
type CurrentSlide = Assert<Equal<typeof slick.currentSlide, number>>;
type Animating = Assert<Equal<typeof slick.animating, boolean>>;
type Paused = Assert<Equal<typeof slick.paused, boolean>>;
type Destroyed = Assert<Equal<typeof slick.destroyed, boolean>>;
type Scrollable = Assert<Equal<typeof slick.scrollable, boolean>>;
// @ts-expect-error scrollable is read-only
slick.scrollable = true;
type Suspended = Assert<Equal<typeof slick.suspended, boolean>>;
// @ts-expect-error suspended is read-only
slick.suspended = false;
const reversible = new Slick(root, {
  reslick: true,
  responsive: [{ breakpoint: 768, settings: "unslick" }],
});
reversible.setOption("reslick", false);
const reslick = reversible.getOption("reslick");
type Reslick = Assert<Equal<typeof reslick, boolean>>;
slick.setOption("pauseOnOutOfView", 0.5);
const pauseOnOutOfView = slick.getOption("pauseOnOutOfView");
type PauseOnOutOfView = Assert<Equal<typeof pauseOnOutOfView, boolean | number>>;
const coreInstance = Slick.getInstance(root);
const selectorInstance = Slick.getInstance(".carousel");
const jqueryInstance = JQuerySlick.getInstance(root);
type CoreInstance = Assert<Equal<typeof coreInstance, Slick | undefined>>;
type SelectorInstance = Assert<Equal<typeof selectorInstance, Slick | undefined>>;
type JQueryInstance = Assert<Equal<typeof jqueryInstance, Slick | undefined>>;
type NoGlobalSlick = Assert<Equal<Extract<keyof HTMLElement, "slick">, never>>;
coreInstance?.next();

class CarouselElement extends HTMLElement {
  private slick: Slick | undefined;

  connectedCallback() {
    this.slick = Slick.init(this);
  }

  disconnectedCallback() {
    this.slick?.destroy();
    this.slick = undefined;
  }
}
customElements.define("carousel-element", CarouselElement);

class CustomSlick extends Slick {
  customProperty = true;
}
const customInstance = CustomSlick.getInstance(root);
type CustomInstance = Assert<Equal<typeof customInstance, CustomSlick | undefined>>;
const customFactory = CustomSlick.getOrCreateInstance(".carousel", settings);
type CustomFactory = Assert<Equal<typeof customFactory, CustomSlick>>;
const elementInit = Slick.init(root, settings);
const selectorInit = Slick.init(".carousel");
const nodeListInit = Slick.init(document.querySelectorAll(".carousel"));
const collectionInit = Slick.init(root.children);
const iterableInit = CustomSlick.init(new Set([root]));
const customInit = CustomSlick.init(root);
type ElementInit = Assert<Equal<typeof elementInit, Slick>>;
type SelectorInit = Assert<Equal<typeof selectorInit, Slick[]>>;
type NodeListInit = Assert<Equal<typeof nodeListInit, Slick[]>>;
type CollectionInit = Assert<Equal<typeof collectionInit, Slick[]>>;
type IterableInit = Assert<Equal<typeof iterableInit, CustomSlick[]>>;
type CustomInit = Assert<Equal<typeof customInit, CustomSlick>>;

const chain = customInit.next().prev().goTo(root, true).goTo(0).play().pause()
  .addSlide(root).addSlide(root.querySelectorAll("div")).removeSlide(0)
  .filterSlides("div").unfilterSlides().setOption("slidesToShow", 3)
  .setOption({ arrows: false, dots: true }).setPosition().refresh();
type Chain = Assert<Equal<typeof chain, CustomSlick>>;
declare const optionPatch: Partial<SlickOptions>;
slick.setOption(optionPatch);
type Teardown = Assert<Equal<ReturnType<Slick["destroy"]>, void>>;
root.addEventListener("slick:afterChange", (event) => {
  type Event = Assert<Equal<typeof event, SlickEvent<"afterChange">>>;
  type Detail = Assert<Equal<typeof event.detail, SlickEventMap["afterChange"]>>;
  type Index = Assert<Equal<typeof event.detail.currentSlide, number>>;
});
document.addEventListener("slick:init", (e) => {
  const instance = e.detail.slick;
  type Instance = Assert<Equal<typeof instance, Slick>>;
});
window.addEventListener("slick:init", (e) => {
  const instance = e.detail.slick;
  type Instance = Assert<Equal<typeof instance, Slick>>;
});
type DOMEvents = Assert<Equal<
  { [K in keyof SlickEventMap]: HTMLElementEventMap[`slick:${K}`] },
  { [K in keyof SlickEventMap]: CustomEvent<SlickEventMap[K]> }
>>;
function onChange(this: Slick, { slick, currentSlide }: SlickEventMap["afterChange"]) {
  slick.goTo(currentSlide);
}
const unsubscribe = slick.on("afterChange", function ({ slick, currentSlide }) {
  type Instance = Assert<Equal<typeof slick, Slick>>;
  type Index = Assert<Equal<typeof currentSlide, number>>;
  type Receiver = Assert<Equal<typeof this, Slick>>;
}, { once: true, signal: new AbortController().signal });
type Unsubscribe = Assert<Equal<typeof unsubscribe, () => void>>;
slick.off("afterChange", onChange);
slick.off("afterChange");
slick.off();
customInit.on("swipe", function ({ direction }) {
  type Direction = Assert<Equal<typeof direction, "left" | "right" | "up" | "down">>;
  type Receiver = Assert<Equal<typeof this, CustomSlick>>;
});

new Slick(root, {
  signal: new AbortController().signal,
  on: {
    init({ slick }) {
      type Instance = Assert<Equal<typeof slick, Slick>>;
      type Receiver = Assert<Equal<typeof this, Slick>>;
    },
    afterChange({ currentSlide }) {
      type Index = Assert<Equal<typeof currentSlide, number>>;
    },
  },
  onClone(clone, original, instance) {
    type Clone = Assert<Equal<typeof clone, HTMLElement>>;
    type Original = Assert<Equal<typeof original, HTMLElement>>;
    type Instance = Assert<Equal<typeof instance, Slick>>;
    return () => {};
  },
});

new Slick(root, { lazyLoad: "anticipated" })
  .on("lazyLoaded", ({ image, source }) => {
    type Image = Assert<Equal<typeof image, HTMLImageElement>>;
    type Source = Assert<Equal<typeof source, string>>;
  });

declare const jquery: unknown;
const registered: boolean = registerJQueryPlugin(jquery);
declare const collection: JQuery;
const current: number | undefined = collection.slick("slickCurrentSlide");
const bridgeCount: number | undefined = collection.slick("getOption", "slidesToShow");
const bridgeInstance: Slick | undefined = collection.slick("getSlick");
const bridgeChain = collection.slick("next").slick("slickSetOption", "dots", true, false);
type BridgeChain = Assert<Equal<typeof bridgeChain, JQuery>>;

// @ts-expect-error options are not open-ended
new Slick(root, { notAnOption: true });
// @ts-expect-error slidesToShow requires a number
slick.setOption("slidesToShow", "3");
// @ts-expect-error a key/value update has no refresh flag
slick.setOption("slidesToShow", 3, true);
// @ts-expect-error an object update has no refresh flag
slick.setOption({ arrows: false }, true);
// @ts-expect-error on is a creation-only option
slick.setOption({ arrows: false, on: {} });
// @ts-expect-error signal is a creation-only option
slick.setOption({ arrows: false, signal: new AbortController().signal });
// @ts-expect-error invalid option key
slick.getOption("unknown");
const onOption = slick.getOption("on");
const signalOption = slick.getOption("signal");
type OnOption = Assert<Equal<typeof onOption, undefined>>;
type SignalOption = Assert<Equal<typeof signalOption, undefined>>;
// @ts-expect-error instance events use short names
slick.on("slick:afterChange", () => {});
// @ts-expect-error native subscriptions do not accept namespaces
slick.on("afterChange.gallery", () => {});
// @ts-expect-error invalid responsive setting
new Slick(root, { responsive: [{ breakpoint: 768, settings: "disable" }] });
// @ts-expect-error original slide snapshot is readonly
slick.slides.push(root);
// @ts-expect-error the root is read-only
slick.element = root;
// @ts-expect-error the slide snapshot cannot be replaced
slick.slides = [root];
// @ts-expect-error slide count is read-only
slick.slideCount = 0;
// @ts-expect-error current slide is read-only
slick.currentSlide = 0;
// @ts-expect-error animation state is read-only
slick.animating = false;
// @ts-expect-error autoplay pause state is read-only
slick.paused = false;
// @ts-expect-error teardown state is read-only
slick.destroyed = false;
// @ts-expect-error use destroyed
slick.unslicked;
// @ts-expect-error use destroy()
slick.unslick();
// @ts-expect-error already an instance
slick.getSlick();
// @ts-expect-error use currentSlide
slick.getCurrent();
// @ts-expect-error aliases are only jQuery commands
slick.slickNext();
// @ts-expect-error aliases are only jQuery commands
slick.slickPrev();
// @ts-expect-error aliases are only jQuery commands
slick.slickGoTo(0);
// @ts-expect-error aliases are only jQuery commands
slick.slickPause();
// @ts-expect-error aliases are only jQuery commands
slick.slickPlay();
// @ts-expect-error aliases are only jQuery commands
slick.slickAdd(root);
// @ts-expect-error aliases are only jQuery commands
slick.slickRemove(0);
// @ts-expect-error aliases are only jQuery commands
slick.slickFilter("div");
// @ts-expect-error aliases are only jQuery commands
slick.slickUnfilter();
// @ts-expect-error aliases are only jQuery commands
slick.slickSetOption("dots", true);
// @ts-expect-error aliases are only jQuery commands
slick.slickGetOption("dots");
// @ts-expect-error aliases are only jQuery commands
slick.slickCurrentSlide();
// @ts-expect-error options are internal
slick.options;
// @ts-expect-error internal layout methods are private
slick.getLeft(0);

// Public target type: no internal collection wrapper.
import type { SlickTarget } from "../dist/modern-slick";
type NavFor = Assert<Equal<SlickOptions["asNavFor"], SlickTarget>>;
const navTargets: SlickTarget[] = ["#thumbs", root, [root], root.children, null, undefined];

// Custom element entry.
import { defineSlickElement, SlickCarouselElement } from "../dist/element";
const queried = document.querySelector("slick-carousel");
type Queried = Assert<Equal<typeof queried, SlickCarouselElement | null>>;
declare const carousel: SlickCarouselElement;
type ElementSlick = Assert<Equal<typeof carousel.slick, Slick | undefined>>;
type ElementReady = Assert<Equal<typeof carousel.ready, Promise<Slick>>>;
type Activate = Assert<Equal<ReturnType<typeof carousel.activate>, Promise<Slick>>>;
carousel.options = { slidesToShow: 2, on: { init({ slick }) { slick.next(); } } };
// @ts-expect-error the instance is read-only
carousel.slick = undefined;
const definedElement = defineSlickElement("product-carousel");
type DefinedElement = Assert<Equal<typeof definedElement, typeof SlickCarouselElement | undefined>>;
