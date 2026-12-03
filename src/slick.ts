/**
 * modern-slick — TypeScript / native-DOM port of the original slick-carousel.
 *
 * The implementation follows Slick's established logic while targeting native
 * browser APIs. See README.md for the supported API and migration differences.
 */

import { off, on } from "./events";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export interface SlickResponsiveBlock {
  breakpoint: number;
  settings: Partial<SlickOptions> | "unslick";
}

/** An element, a selector for elements, or a list of elements. */
export type SlickTarget = string | Element | ArrayLike<Element> | null | undefined;

export interface SlickOptions {
  accessibility: boolean;
  adaptiveHeight: boolean;
  appendArrows: SlickTarget;
  appendDots: SlickTarget;
  arrows: boolean;
  asNavFor: SlickTarget;
  prevArrow: string | Element;
  nextArrow: string | Element;
  autoplay: boolean;
  autoplaySpeed: number;
  centerMode: boolean;
  centerPadding: string;
  cssEase: string;
  customPaging: (slick: SlickInstance, i: number) => SlickDomContent;
  onClone?: (
    clone: HTMLElement,
    original: HTMLElement,
    slick: SlickInstance,
  ) => void | (() => void);
  dots: boolean;
  dotsClass: string;
  draggable: boolean;
  easing: string;
  edgeFriction: number;
  fade: boolean;
  focusOnSelect: boolean;
  focusOnChange: boolean;
  infinite: boolean;
  initialSlide: number;
  lazyLoad: "ondemand" | "progressive" | "anticipated";
  mobileFirst: boolean;
  pauseOnHover: boolean;
  pauseOnFocus: boolean;
  pauseOnDotsHover: boolean;
  respondTo: "window" | "slider" | "min";
  responsive: SlickResponsiveBlock[] | null;
  rows: number;
  rtl: boolean;
  slide: string;
  slidesPerRow: number;
  slidesToShow: number;
  slidesToScroll: number;
  speed: number;
  swipe: boolean;
  swipeToSlide: boolean;
  touchMove: boolean;
  touchThreshold: number;
  useCSS: boolean;
  useTransform: boolean;
  variableWidth: boolean;
  vertical: boolean;
  verticalSwiping: boolean;
  waitForAnimate: boolean;
  zIndex: number;
}

export type SlickInstance = Slick;
export type JQuerySlickOptions = Partial<SlickOptions>;
export type JQuerySlickResponsiveBlock = SlickResponsiveBlock;
export type JQuerySlick = Slick;
export type JQuerySlickInstance = SlickInstance;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

type SlickAttributeValue = string | number | null;
export type SlickDomContent = Node | ArrayLike<Node> | string;
type SlickFilterCallback = (index: number, element: Element) => boolean;
export type SlickFilter = string | SlickFilterCallback | ArrayLike<Element>;
export interface SlickEventMap {
  init: [slick: Slick];
  reInit: [slick: Slick];
  destroy: [slick: Slick];
  unslick: [slick: Slick, breakpoint?: number];
  breakpoint: [slick: Slick, breakpoint: number | null];
  setPosition: [slick: Slick];
  beforeChange: [slick: Slick, currentSlide: number, nextSlide: number];
  afterChange: [slick: Slick, currentSlide: number];
  swipe: [slick: Slick, direction: string];
  edge: [slick: Slick, direction: string];
  lazyLoaded: [slick: Slick, image: HTMLImageElement, source: string];
  lazyLoadError: [slick: Slick, image: HTMLImageElement, source: string];
  allImagesLoaded: [slick: Slick];
}
type PointerEventData = Event & Partial<Pick<MouseEvent, "clientX" | "clientY"> & Pick<TouchEvent, "touches">>;
type TouchState = Partial<{ startX: number; startY: number; curX: number; curY: number; swipeLength: number; minSwipe: number; fingerCount: number; edgeHit: boolean }>;
type SlickElement = Element & { slick?: Slick };
type SlideMotion = { index: number; done: boolean; settled: boolean };
type LazyRequest = {
  source: string;
  status: "loading" | "loaded" | "failed";
  notify: () => void;
};

const ADA_FOCUSABLE_SELECTOR = "a, input, button, select";
const HTML_EXPR = /^(?:\s*(<[\w\W]+>)[^>]*)$/;
const instances = new WeakMap<Element, Slick>();
const CONTROL_ATTRIBUTES = [
  "class", "style", "aria-disabled", "aria-hidden", "tabindex",
  "role", "id", "aria-controls", "aria-label", "aria-selected",
] as const;
const SLIDE_ATTRIBUTES = [
  "class", "style", "aria-hidden", "data-slick-index", "role", "id",
  "aria-describedby", "tabindex",
] as const;

function mergeOptions(base: SlickOptions, ...overrides: Partial<SlickOptions>[]): SlickOptions {
  const merged: Record<PropertyKey, unknown> = Object.create(null);
  for (const options of [base, ...overrides]) {
    const source = options as Record<PropertyKey, unknown>;
    for (const key of Reflect.ownKeys(source)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      if (!Object.prototype.propertyIsEnumerable.call(source, key)) continue;
      const value = source[key];
      if (value !== undefined) merged[key] = value;
    }
  }
  return merged as unknown as SlickOptions;
}

function clearLazyAttributes(image: HTMLImageElement): void {
  for (const name of ["data-lazy", "data-srcset", "data-sizes"]) image.removeAttribute(name);
  image.classList.remove("slick-loading");
}

function fireEvent<K extends keyof SlickEventMap>(root: Element, name: K, detail: SlickEventMap[K]): void {
  root.dispatchEvent(new CustomEvent(name, { bubbles: true, cancelable: true, detail }));
}

function setElementAttribute(
  element: Element,
  name: string,
  value: SlickAttributeValue,
): void {
  if (value === null) {
    // Reading the attribute synchronizes pending inline style changes before removal.
    if (element.getAttribute(name) !== null) element.removeAttribute(name);
  } else {
    element.setAttribute(name, String(value));
  }
}

function setElementAttributes(
  element: Element,
  attrs: Record<string, SlickAttributeValue>,
): void {
  for (const [name, value] of Object.entries(attrs)) {
    setElementAttribute(element, name, value);
  }
}

function setAttributesOnElements(
  elements: Iterable<Element>,
  attrs: Record<string, SlickAttributeValue>,
): void {
  for (const element of elements) {
    setElementAttributes(element, attrs);
  }
}

function addClassName(elements: Iterable<Element>, className: string): void {
  const classNames = className.split(/\s+/).filter(Boolean);
  if (!classNames.length) return;

  for (const element of elements) {
    element.classList.add(...classNames);
  }
}

function removeClassName(elements: Iterable<Element>, className: string): void {
  const classNames = className.split(/\s+/).filter(Boolean);
  if (!classNames.length) return;

  for (const element of elements) {
    element.classList.remove(...classNames);
  }
}

function addClassToSlice(
  elements: Element[],
  start: number,
  end: number,
  className: string,
): void {
  addClassName(elements.slice(start, end), className);
}

function removeAttributesFromElements(
  elements: Iterable<Element>,
  names: string,
): void {
  const attributeNames = names.split(/\s+/).filter(Boolean);
  if (!attributeNames.length) return;

  for (const element of elements) {
    for (const name of attributeNames) {
      element.removeAttribute(name);
    }
  }
}

function isHtml(value: unknown): boolean {
  return typeof value === "string" && HTML_EXPR.test(value.trim());
}

// Markup options must contain trusted, developer-provided HTML.
function parseHtml(markup: string): DocumentFragment {
  const template = document.createElement("template");
  template.innerHTML = markup.trim();
  return template.content;
}

function resolveElements(target: SlickTarget): Element[] {
  if (target == null) return [];
  if (typeof target === "string") {
    return isHtml(target)
      ? Array.from(parseHtml(target).children)
      : Array.from(document.querySelectorAll(target.trim()));
  }
  return target instanceof Element ? [target] : Array.from(target);
}

function appendSlickContent(parent: Element, content: SlickDomContent): void {
  if (content == null) return;
  if (content instanceof Node) {
    parent.appendChild(content);
  } else if (typeof content === "string") {
    if (isHtml(content)) parent.appendChild(parseHtml(content));
    else parent.textContent = content;
  } else {
    // Legacy customPaging callbacks can return a jQuery collection.
    for (const node of Array.from(content)) {
      if (node instanceof Node) parent.appendChild(node);
    }
  }
}

function resolveSlickInsertNodes(content: SlickDomContent): Node[] {
  if (content == null) return [];
  if (content instanceof Node) return [content];
  return typeof content === "string" ? resolveElements(content) : Array.from(content);
}

function setArrowDisabledState(elements: Element[], disabled: boolean): void {
  if (disabled) {
    addClassName(elements, "slick-disabled");
  } else {
    removeClassName(elements, "slick-disabled");
  }

  setAttributesOnElements(elements, {
    "aria-disabled": disabled ? "true" : "false",
  });
}

function getComputedPaddingTop(element: Element | null | undefined): number {
  if (!(element instanceof HTMLElement)) return 0;

  return parseFloat(getComputedStyle(element).paddingTop || "0") || 0;
}

function getContentWidth(element: Element | null | undefined): number {
  if (!(element instanceof HTMLElement)) return 0;

  const cs = element.ownerDocument.defaultView!.getComputedStyle(element);
  const rect = element.getBoundingClientRect();

  // jQuery's `.width()` always returns the content-box width. A DOMRect from
  // getBoundingClientRect() is always the *border-box* width (content + padding
  // + border) regardless of `box-sizing`, so padding + border must be
  // subtracted unconditionally. Subtracting only for `border-box` (the previous
  // behaviour) over-reported content-box elements by padding + border — e.g. a
  // padded `.slick-list` in centerMode — corrupting slideWidth/listWidth.
  return (
    rect.width -
    parseFloat(cs.paddingLeft || "0") -
    parseFloat(cs.paddingRight || "0") -
    parseFloat(cs.borderLeftWidth || "0") -
    parseFloat(cs.borderRightWidth || "0")
  );
}

function getOuterWidth(
  element: Element | null | undefined,
  includeMargin = false,
): number {
  if (!(element instanceof HTMLElement)) return 0;

  let width = element.getBoundingClientRect().width;
  if (includeMargin) {
    const cs = element.ownerDocument.defaultView!.getComputedStyle(element);
    width +=
      parseFloat(cs.marginLeft || "0") + parseFloat(cs.marginRight || "0");
  }

  return width;
}

function getContentHeight(element: Element | null | undefined): number {
  if (!(element instanceof HTMLElement)) return 0;

  const cs = element.ownerDocument.defaultView!.getComputedStyle(element);
  const rect = element.getBoundingClientRect();

  // See getContentWidth: getBoundingClientRect() is always border-box, so
  // padding + border are subtracted unconditionally to match jQuery `.height()`.
  return (
    rect.height -
    parseFloat(cs.paddingTop || "0") -
    parseFloat(cs.paddingBottom || "0") -
    parseFloat(cs.borderTopWidth || "0") -
    parseFloat(cs.borderBottomWidth || "0")
  );
}

function getOuterHeight(
  element: Element | null | undefined,
  includeMargin = false,
): number {
  if (!(element instanceof HTMLElement)) return 0;

  let height = element.getBoundingClientRect().height;
  if (includeMargin) {
    const cs = element.ownerDocument.defaultView!.getComputedStyle(element);
    height +=
      parseFloat(cs.marginTop || "0") + parseFloat(cs.marginBottom || "0");
  }

  return height;
}

function getPointerCoordinates(event: PointerEventData): { x: number; y: number } {
  const touch = event.touches?.[0];

  return {
    x: touch ? touch.pageX : (event.clientX ?? Number.NaN),
    y: touch ? touch.pageY : (event.clientY ?? Number.NaN),
  };
}

function closestMatchingElement(
  target: EventTarget | null,
  selector: string,
): HTMLElement | null {
  if (target instanceof Element) {
    return target.closest(selector) as HTMLElement | null;
  }

  if (target instanceof Node) {
    return target.parentElement?.closest(selector) as HTMLElement | null;
  }

  return null;
}

function closestSlickSlide(target: EventTarget | null): HTMLElement | null {
  return closestMatchingElement(target, ".slick-slide");
}

function directTrackSlides(track: HTMLElement | null, selector?: string): HTMLElement[] {
  return track ? directChildrenMatching(track, selector) : [];
}

function directDotItems(dots: HTMLElement | null): HTMLElement[] {
  return dots ? directChildrenMatching(dots, "li") : [];
}

function elementSiblingIndex(element: Element | null | undefined): number {
  if (!element?.parentElement) return -1;
  return Array.from(element.parentElement.children).indexOf(element);
}

function stripIdsFromSubtree(element: Element): void {
  element.removeAttribute("id");
  element.querySelectorAll("[id]").forEach((descendant) => {
    descendant.removeAttribute("id");
  });
}

function directChildrenMatching(
  parent: ParentNode,
  selector?: string,
): HTMLElement[] {
  return Array.from(parent.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && (!selector || child.matches(selector)),
  );
}

/* ------------------------------------------------------------------ */
/* Slick class                                                         */
/* ------------------------------------------------------------------ */

export class Slick {
  static defaults: SlickOptions = {
    accessibility: true,
    adaptiveHeight: false,
    appendArrows: undefined,
    appendDots: undefined,
    arrows: true,
    asNavFor: null,
    prevArrow:
      '<button class="slick-prev" aria-label="Previous" type="button">Previous</button>',
    nextArrow:
      '<button class="slick-next" aria-label="Next" type="button">Next</button>',
    autoplay: false,
    autoplaySpeed: 3000,
    centerMode: false,
    centerPadding: "50px",
    cssEase: "ease",
    customPaging: function (_slick: SlickInstance, i: number): Element {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = String(i + 1);
      return button;
    },
    dots: false,
    dotsClass: "slick-dots",
    draggable: true,
    easing: "linear",
    edgeFriction: 0.35,
    fade: false,
    focusOnSelect: false,
    focusOnChange: false,
    infinite: true,
    initialSlide: 0,
    lazyLoad: "ondemand",
    mobileFirst: false,
    pauseOnHover: true,
    pauseOnFocus: true,
    pauseOnDotsHover: false,
    respondTo: "window",
    responsive: null,
    rows: 1,
    rtl: false,
    slide: "",
    slidesPerRow: 1,
    slidesToShow: 1,
    slidesToScroll: 1,
    speed: 500,
    swipe: true,
    swipeToSlide: false,
    touchMove: true,
    touchThreshold: 5,
    useCSS: true,
    useTransform: true,
    variableWidth: false,
    vertical: false,
    verticalSwiping: false,
    waitForAnimate: true,
    zIndex: 1000,
  };

  // Mutable state — names & defaults match original.
  #activeBreakpoint: number | null = null;
  #animType: "transform" | false | null = null;
  #breakpoints: number[] = [];
  #breakpointSettings = new Map<number, SlickResponsiveBlock["settings"]>();
  #focussed = false;
  #interrupted = false;
  #paused = true;
  #positionProp: "left" | "top" | null = null;
  #shouldClick = true;
  readonly #root: Element;
  #rootNodes: Node[];
  #allSlides: HTMLElement[] = [];
  #filter: string | SlickFilterCallback | Set<Element> | null = null;
  #rowContents = new Map<Element, HTMLElement[]>();
  #gridBuilt = false;
  #setupActions: (() => void)[] | null = null;
  #constructing = true;
  #destroyRequested = false;
  #transformType: "transform" | null = null;
  #transitionType: "transition" | null = null;
  #windowWidth = 0;
  #windowDelay = 0;
  #instanceEvents: AbortController | null = null;
  #buildEvents: AbortController | null = null;
  #controlEvents: AbortController | null = null;
  #pendingLazyRequests = new Map<HTMLImageElement, AbortController>();
  #lazyImages = new WeakMap<HTMLImageElement, LazyRequest>();
  #lazyBuild: AbortController | null = null;
  #pendingTimeouts = new Set<ReturnType<typeof setTimeout>>();
  #pendingFrames = new Set<number>();
  #elementAnimationQueues = new Map<HTMLElement, Array<() => void>>();
  #motions: SlideMotion[] = [];
  #motion: SlideMotion | null = null;
  #deliveringChanges = false;
  #motionTransitions = new Map<HTMLElement, string>();
  #transformPosition = 0;
  #cloneSources = new WeakMap<HTMLElement, HTMLElement>();
  #cloneCleanups = new WeakMap<HTMLElement, () => void>();
  #originalRootClass: string | null = null;
  #slideAttributes = new WeakMap<HTMLElement, (string | null)[]>();
  #descendantTabIndexes = new WeakMap<Element, string | null>();
  #shortCenterAdaptiveHeight = false;

  /** Look up a live carousel of this class on the given root. */
  static getInstance<T extends typeof Slick>(
    this: T,
    element: Element | null | undefined,
  ): InstanceType<T> | undefined {
    const instance = element ? instances.get(element) : undefined;
    return instance instanceof this && !instance.unslicked
      ? instance as InstanceType<T>
      : undefined;
  }

  /** The root element passed to the constructor. */
  get element(): Element { return this.#root; }

  /** Snapshot of the current original slides, excluding loop clones. */
  get slides(): readonly HTMLElement[] { return this.#slides.slice(); }

  get slideCount(): number { return this.#slideCount; }
  get currentSlide(): number { return this.#currentSlide; }
  get animating(): boolean { return this.#animating; }
  get unslicked(): boolean { return this.#unslicked; }

  #slideAt(index: number): HTMLElement | undefined {
    return this.#slides[index < 0 ? this.#slides.length + index : index];
  }

  /** Resolve a rendered slide, including a loop clone, to its source slide. */
  getOriginalSlide(slide: HTMLElement): HTMLElement {
    return this.#cloneSources.get(slide) ?? slide;
  }

  #createClone(original: HTMLElement, index: number): HTMLElement {
    const clone = original.cloneNode(true) as HTMLElement;
    stripIdsFromSubtree(clone);
    clone.setAttribute("data-slick-index", String(index));
    clone.classList.add("slick-cloned");
    this.#cloneSources.set(clone, original);
    // cloneNode does not preserve every live form control state (notably select).
    const selector = "input, textarea, select";
    const sources = Array.from(original.querySelectorAll(selector));
    const copies = Array.from(clone.querySelectorAll(selector));
    sources.forEach((source, i) => {
      const copy = copies[i];
      if (source instanceof HTMLInputElement && copy instanceof HTMLInputElement) {
        if (source.type !== "file") copy.value = source.value;
        copy.checked = source.checked;
        copy.indeterminate = source.indeterminate;
      } else if (source instanceof HTMLTextAreaElement && copy instanceof HTMLTextAreaElement) {
        copy.value = source.value;
      } else if (source instanceof HTMLSelectElement && copy instanceof HTMLSelectElement) {
        Array.from(source.options).forEach((option, n) => { if (copy.options[n]) copy.options[n].selected = option.selected; });
      }
    });
    return clone;
  }

  #initializeClone(clone: HTMLElement, original: HTMLElement): void {
    const cleanup = this.#options.onClone?.(clone, original, this);
    if (typeof cleanup === "function") this.#cloneCleanups.set(clone, cleanup);
  }

  #removeClones(): void {
    for (const clone of directTrackSlides(this.#slideTrack, ".slick-cloned")) {
      const cleanup = this.#cloneCleanups.get(clone);
      this.#cloneCleanups.delete(clone);
      try {
        cleanup?.();
      } catch (error) {
        // A consumer callback must not prevent the remaining teardown.
        console.error("Slick: clone cleanup failed", error);
      } finally {
        clone.remove();
      }
    }
  }

  #animateValue(
    from: number,
    to: number,
    update: (value: number) => void,
    done?: () => void,
    duration = this.#options.speed,
    easing = this.#options.easing,
  ): void {
    if (duration <= 0) {
      update(to);
      done?.();
      return;
    }

    const start = performance.now();
    let frame: number;
    const tick = (now: number) => {
      this.#pendingFrames.delete(frame);
      if (this.#unslicked) return;
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const eased =
        easing === "swing" ? 0.5 - Math.cos(progress * Math.PI) / 2 : progress;
      update(from + (to - from) * eased);
      if (progress === 1) {
        done?.();
      } else {
        frame = window.requestAnimationFrame(tick);
        this.#pendingFrames.add(frame);
      }
    };

    frame = window.requestAnimationFrame(tick);
    this.#pendingFrames.add(frame);
  }

  // Slick's element animations share a queue. Transform fallback instances
  // animate independent values, as in Slick 1.8.1.
  #animateElement(
    element: HTMLElement,
    property: "left" | "top" | "height" | "opacity",
    to: number,
    done?: () => void,
  ): void {
    const duration = this.#options.speed;
    const easing = this.#options.easing;
    const existing = this.#elementAnimationQueues.get(element);
    const queue = existing ?? [];

    const run = () => {
      const computed = parseFloat(getComputedStyle(element)[property]);
      const from = Number.isFinite(computed) ? computed : property === "opacity" ? 1 : 0;
      this.#animateValue(
        from,
        to,
        (value) => {
          element.style[property] = property === "opacity" ? String(value) : value + "px";
        },
        () => {
          try {
            done?.();
          } finally {
            // The completion handler may have destroyed or refreshed Slick.
            if (this.#elementAnimationQueues.get(element) === queue) {
              queue.shift();
              if (queue.length) {
                queue[0]();
              } else {
                this.#elementAnimationQueues.delete(element);
                if (this.#motion?.done) this.#settleMotion(this.#motion);
              }
            }
          }
        },
        duration,
        easing,
      );
    };

    queue.push(run);
    if (!existing) {
      this.#elementAnimationQueues.set(element, queue);
      run();
    }
  }

  #cancelAnimations(): void {
    for (const timer of this.#pendingTimeouts) clearTimeout(timer);
    this.#pendingTimeouts.clear();
    for (const frame of this.#pendingFrames) window.cancelAnimationFrame(frame);
    this.#pendingFrames.clear();
    this.#elementAnimationQueues.clear();
    this.#motions = [];
    this.#motion = null;
    this.#clearMotionTransitions();
    this.#animating = false;
  }

  #previousDirection: string | null = null;
  #ownsDirection = false;
  #rowStyles = new Map<HTMLElement, string | null>();

  #schedule(callback: () => void, delay: number): void {
    const timer = setTimeout(() => {
      this.#pendingTimeouts.delete(timer);
      if (!this.#unslicked) callback();
    }, delay);
    this.#pendingTimeouts.add(timer);
  }

  #restoreDirection(): void {
    if (!this.#ownsDirection) return;
    const slider = this.#root;
    // Do not overwrite a direction changed by the consumer in the meantime.
    if (slider.getAttribute("dir") === "rtl") {
      setElementAttribute(slider, "dir", this.#previousDirection);
    }
    this.#ownsDirection = false;
  }

  #syncDirection(): void {
    if (!this.#options.rtl) {
      this.#restoreDirection();
      return;
    }
    const slider = this.#root;
    if (!this.#ownsDirection) {
      this.#previousDirection = slider.getAttribute("dir");
      this.#ownsDirection = true;
    }
    slider.setAttribute("dir", "rtl");
  }

  #list: HTMLElement | null = null;
  #slideTrack: HTMLElement | null = null;
  #slides: HTMLElement[] = [];
  #dots: HTMLElement | null = null;
  #prevArrow: Element[] = [];
  #nextArrow: Element[] = [];

  #options: SlickOptions;
  #baseOptions: SlickOptions;
  #createdArrows = new Set<Element>();
  #controlAttributes = new Map<Element, (string | null)[]>();
  #dotContents = new Map<Node, { parent: Node | null; next: Node | null }>();

  #animating = false;
  #autoPlayTimer: ReturnType<typeof setInterval> | null = null;
  #currentSlide = 0;
  #direction = 1;
  #listWidth: number | null = null;
  #listHeight: number | null = null;
  #scrolling = false;
  #slideCount = 0;
  #slideWidth = 0;
  #swipeLeft: number | null = null;
  #swiping = false;
  #unslicked = false;
  #dragging = false;
  #transformsEnabled = false;
  #touchObject: TouchState = {};

  #instanceUid: number;
  static #instanceCounter = 0;

  constructor(element: Element | string, settings?: Partial<SlickOptions>) {
    const el =
      typeof element === "string"
        ? document.querySelector(element)
        : element;
    if (!el) {
      throw new Error("Slick: target element not found");
    }
    this.#root = el;

    if (this.#root.classList.contains("slick-initialized")) {
      throw new Error("Slick: target is already initialized");
    }

    this.#baseOptions = mergeOptions(Slick.defaults, settings ?? {}, this.#readDataAttr(el));
    this.#options = this.#baseOptions;
    this.#computeOptions();
    this.#currentSlide = this.#options.initialSlide;
    this.#rootNodes = Array.from(el.childNodes);
    this.#originalRootClass = el.getAttribute("class");

    this.#instanceUid = ++Slick.#instanceCounter;
    this.#runSetup(() => {
      // Keep the legacy instance property for the jQuery bridge.
      (el as SlickElement).slick = this;
      instances.set(el, this);
      this.#registerBreakpoints();
      this.#init(true);
    }, true);
  }

  #runSetup(build: () => void, creation = false): void {
    if (this.#setupActions) {
      build();
      return;
    }
    const actions: (() => void)[] = [];
    this.#setupActions = actions;
    try {
      build();
      if (creation && !this.#destroyRequested) fireEvent(this.#root, "init", [this]);
      this.#setupActions = null;
      if (this.#destroyRequested) {
        this.#teardown(false);
        return;
      }
      for (const action of actions) {
        if (this.#unslicked) break;
        action();
      }
      if (creation) this.#constructing = false;
      this.#startLazyLoading();
    } catch (error) {
      this.#teardown(false, true);
      throw error;
    } finally {
      this.#setupActions = null;
    }
  }

  #deferMutation(action: () => void): boolean {
    if (this.#unslicked || this.#destroyRequested) return true;
    if (!this.#setupActions) return false;
    this.#setupActions.push(action);
    return true;
  }

  #computeOptions(): void {
    const settings = this.#activeBreakpoint === null
      ? undefined
      : this.#breakpointSettings.get(this.#activeBreakpoint);
    const options = mergeOptions(this.#baseOptions, settings && settings !== "unslick" ? settings : {});
    if (options.centerMode === true || options.swipeToSlide === true) options.slidesToScroll = 1;
    if (options.fade) {
      options.centerMode = false;
      options.zIndex = typeof options.zIndex === "number" ? Math.max(3, options.zIndex) : Slick.defaults.zIndex;
    }
    this.#options = options;
  }

  #readDataAttr(el: Element): Partial<SlickOptions> {
    if (!el) return {};
    const raw = el.getAttribute("data-slick");
    if (!raw) return {};
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Partial<SlickOptions> : {};
    } catch {
      return {};
    }
  }

  /* ============================================================== */
  /* DOM build / teardown                                            */
  /* ============================================================== */

  #rememberSlideAttributes(slides: HTMLElement[]): void {
    for (const slide of slides) {
      if (!this.#slideAttributes.has(slide)) {
        this.#slideAttributes.set(slide, SLIDE_ATTRIBUTES.map(name => slide.getAttribute(name)));
      }
    }
  }

  #setDescendantTabIndex(slides: HTMLElement[], value: string): void {
    for (const slide of slides) {
      for (const descendant of slide.querySelectorAll(ADA_FOCUSABLE_SELECTOR)) {
        if (descendant.closest(".slick-slider") !== this.element) continue;
        if (!slide.classList.contains("slick-cloned") && !this.#descendantTabIndexes.has(descendant)) {
          this.#descendantTabIndexes.set(descendant, descendant.getAttribute("tabindex"));
        }
        descendant.setAttribute("tabindex", value);
      }
    }
  }

  #activateADA(): void {
    const slideTrack = this.#slideTrack;
    if (!slideTrack) return;

    const activeSlides = directTrackSlides(this.#slideTrack, ".slick-active");

    setAttributesOnElements(activeSlides, {
      "aria-hidden": "false",
      tabindex: "0",
    });
    this.#setDescendantTabIndex(activeSlides, "0");
  }

  addSlide(markup: SlickDomContent, index?: number | boolean, addBefore?: boolean): boolean | void {
    return this.slickAdd(markup, index, addBefore);
  }
  slickAdd(markup: SlickDomContent, index?: number | boolean, addBefore?: boolean): boolean | void {
    if (this.#unslicked) return false;
    if (this.#deferMutation(() => this.slickAdd(markup, index, addBefore))) return;
    if (typeof index === "boolean") {
      addBefore = index;
      index = undefined;
    } else if (typeof index === "number" && (index < 0 || index >= this.#slideCount)) {
      return false;
    }

    const slideTrack = this.#slideTrack;
    if (!slideTrack) return false;
    const target = typeof index === "number" ? this.#slideAt(index) : undefined;
    this.#runSetup(() => {
      this.#unload();
      const fragment = document.createDocumentFragment();
      for (const node of resolveSlickInsertNodes(markup)) fragment.appendChild(node);
      const added = directChildrenMatching(fragment, this.#options.slide);
      const anchor = target && (this.#rowContents.get(target) ?? [target]);
      const before = target
        ? addBefore ? target : target.nextSibling
        : addBefore ? slideTrack.firstChild : null;
      slideTrack.insertBefore(fragment, before?.parentNode === slideTrack ? before : null);
      this.#allSlides = this.#allSlides.filter((slide) => !added.includes(slide));
      this.#rootNodes = this.#rootNodes.filter((node) => !added.includes(node as HTMLElement));
      const slideIndex = target
        ? this.#allSlides.indexOf(target) + (addBefore ? 0 : 1)
        : addBefore ? 0 : this.#allSlides.length;
      const rootIndex = anchor?.length
        ? this.#rootNodes.indexOf(addBefore ? anchor[0] : anchor[anchor.length - 1]) + (addBefore ? 0 : 1)
        : addBefore ? 0 : this.#rootNodes.length;
      this.#allSlides.splice(Math.max(0, slideIndex), 0, ...added);
      this.#rootNodes.splice(Math.max(0, rootIndex), 0, ...added);
      this.#rememberSlideAttributes(added);
      this.#applyFilter();
      this.#slides.forEach((slide, i) => slide.setAttribute("data-slick-index", String(i)));
      this.#reinit();
    });
  }

  #animateHeight(): void {
    if (
      this.#effectiveSlidesToShow() === 1 &&
      this.#options.adaptiveHeight === true &&
      this.#options.vertical === false
    ) {
      const list = this.#list;
      const currentSlide = this.#slideAt(this.#currentSlide);
      if (!list || !currentSlide) return;

      const targetHeight = getOuterHeight(currentSlide, true);
      if (this.#options.useCSS === false) {
        this.#animateElement(list, "height", targetHeight);
        return;
      }
      if (this.#options.speed <= 0) {
        list.style.height = targetHeight + "px";
        return;
      }

      this.#setMotionTransition(list, "height");
      list.style.height = targetHeight + "px";
    }
  }

  #animateSlide(targetLeft: number, callback: () => void): void {
    const slideTrack = this.#slideTrack;
    this.#animateHeight();

    if (!slideTrack || !this.#positionProp) {
      callback?.();
      return;
    }

    if (this.#options.rtl === true && this.#options.vertical === false)
      targetLeft = -targetLeft;

    if (!this.#transformsEnabled) {
      this.#animateElement(slideTrack, this.#positionProp, targetLeft, callback);
      return;
    }

    if (this.#options.useCSS === false) {
      this.#animateValue(
        this.#transformPosition,
        targetLeft,
        (value) => {
          this.#transformPosition = value;
          slideTrack.style.transform = this.#options.vertical
            ? `translate(0, ${value}px)`
            : `translate(${value}px, 0)`;
        },
        callback,
      );
      return;
    }

    targetLeft = Math.ceil(targetLeft);
    const transformValue =
      this.#options.vertical === false
        ? "translate3d(" + targetLeft + "px, 0, 0)"
        : "translate3d(0, " + targetLeft + "px, 0)";

    if (this.#options.speed <= 0) {
      slideTrack.style.transform = transformValue;
      callback?.();
      return;
    }

    this.#setMotionTransition(slideTrack, this.#transformType ?? "transform");
    slideTrack.style.transform = transformValue;
    this.#schedule(callback, this.#options.speed);
  }

  #getNavTarget(): Element[] {
    const target = this.#options.asNavFor;
    return target ? resolveElements(target).filter((element) => element !== this.#root) : [];
  }

  #asNavFor(index: number): void {
    for (const element of this.#getNavTarget()) {
      const target = (element as SlickElement).slick;
      if (target) target.#syncNavigation(index);
    }
  }

  #syncNavigation(index: number): void {
    if (this.#deferMutation(() => this.#syncNavigation(index))) return;
    if (this.#animating && this.#options.waitForAnimate) return;
    this.#slideHandler(index, true);
    if (!this.#unslicked && this.#slideCount <= this.#options.slidesToShow && index < this.#slideCount) {
      this.#setSlideClasses(index);
    }
  }

  #setMotionTransition(element: HTMLElement, property: string): void {
    if (!this.#transitionType) return;
    if (!this.#motionTransitions.has(element)) {
      this.#motionTransitions.set(element, element.style.transition);
    }
    element.style.transition = property + " " + this.#options.speed + "ms " + this.#options.cssEase;
  }

  #clearMotionTransitions(): void {
    for (const [element, transition] of this.#motionTransitions) {
      element.style.transition = transition;
    }
    this.#motionTransitions.clear();
  }

  #autoPlay(): void {
    this.#autoPlayClear();
    if (!this.#unslicked && this.#options.autoplay && this.#slideCount > this.#options.slidesToShow) {
      this.#autoPlayTimer = setInterval(
        () => this.#autoPlayIterator(),
        this.#options.autoplaySpeed,
      );
    }
  }

  #autoPlayClear(): void {
    if (this.#autoPlayTimer !== null) clearInterval(this.#autoPlayTimer);
    this.#autoPlayTimer = null;
  }

  #autoPlayIterator(): void {
    let slideTo = this.#currentSlide + this.#options.slidesToScroll;
    if (!this.#paused && !this.#interrupted && !this.#focussed) {
      if (this.#options.infinite === false) {
        if (
          this.#direction === 1 &&
          this.#currentSlide + 1 === this.#slideCount - 1
        ) {
          this.#direction = 0;
        } else if (this.#direction === 0) {
          slideTo = this.#currentSlide - this.#options.slidesToScroll;
          if (this.#currentSlide - 1 === 0) this.#direction = 1;
        }
      }
      this.#slideHandler(slideTo);
    }
  }

  #buildArrows(): void {
    if (this.#options.arrows === true) {
      const prevIsMarkup = isHtml(this.#options.prevArrow);
      const nextIsMarkup = isHtml(this.#options.nextArrow);
      const prevArrowElements = this.#prevArrow = resolveElements(this.#options.prevArrow);
      const nextArrowElements = this.#nextArrow = resolveElements(this.#options.nextArrow);
      for (const [created, arrows] of [
        [prevIsMarkup, prevArrowElements],
        [nextIsMarkup, nextArrowElements],
      ] as const) {
        for (const arrow of arrows) {
          if (created) this.#createdArrows.add(arrow);
          else this.#rememberControl(arrow);
        }
      }
      addClassName(prevArrowElements, "slick-arrow");
      addClassName(nextArrowElements, "slick-arrow");

      if (this.#slideCount > this.#options.slidesToShow) {
        removeClassName(prevArrowElements, "slick-hidden");
        removeAttributesFromElements(prevArrowElements, "aria-hidden tabindex");
        removeClassName(nextArrowElements, "slick-hidden");
        removeAttributesFromElements(nextArrowElements, "aria-hidden tabindex");

        const target = this.#options.appendArrows;
        const appendArrowsTarget = (target ? resolveElements(target)[0] : undefined) ?? this.#root;

        if (prevIsMarkup) {
          for (const element of [...prevArrowElements].reverse()) {
            appendArrowsTarget.prepend(element);
          }
        }
        if (nextIsMarkup) {
          for (const element of nextArrowElements) {
            appendArrowsTarget.append(element);
          }
        }
        if (this.#options.infinite !== true) {
          addClassName(prevArrowElements, "slick-disabled");
          setAttributesOnElements(prevArrowElements, {
            "aria-disabled": "true",
          });
        }
      } else {
        const hiddenArrows = prevArrowElements.concat(nextArrowElements);
        addClassName(hiddenArrows, "slick-hidden");
        setAttributesOnElements(hiddenArrows, {
          "aria-disabled": "true",
          tabindex: "-1",
        });
      }
    }
  }

  #rememberControl(element: Element): void {
    if (!this.#controlAttributes.has(element)) {
      this.#controlAttributes.set(element, CONTROL_ATTRIBUTES.map((name) => element.getAttribute(name)));
    }
  }

  #releaseControls(): void {
    this.#controlEvents?.abort();
    this.#controlEvents = null;
    for (const [element, values] of this.#controlAttributes) {
      CONTROL_ATTRIBUTES.forEach((name, i) => setElementAttribute(element, name, values[i]));
    }
    this.#controlAttributes.clear();
    for (const [node, { parent, next }] of [...this.#dotContents].reverse()) {
      if (parent) parent.insertBefore(node, next?.parentNode === parent ? next : null);
      else node.parentNode?.removeChild(node);
    }
    this.#dotContents.clear();
    for (const arrow of this.#createdArrows) arrow.remove();
    this.#createdArrows.clear();
    this.#dots?.remove();
    this.#dots = null;
    this.#prevArrow = [];
    this.#nextArrow = [];
  }

  #buildDots(): void {
    if (
      this.#options.dots === true &&
      this.#slideCount > this.#options.slidesToShow
    ) {
      const slider = this.#root;
      slider.classList.add("slick-dotted");

      const dot = document.createElement("ul");
      dot.className = this.#options.dotsClass;
      this.#dots = dot;
      for (let i = 0; i <= this.#getDotCount(); i += 1) {
        const dotItem = document.createElement("li");
        const content = this.#options.customPaging.call(this, this, i);
        if (this.#destroyRequested) return;
        if (content != null && typeof content !== "string") {
          const nodes = (content instanceof Node ? [content] : Array.from(content))
            .flatMap((node) => node instanceof DocumentFragment ? Array.from(node.childNodes) : [node]);
          for (const node of nodes) {
            if (!(node instanceof Node) || this.#dotContents.has(node)) continue;
            this.#dotContents.set(node, { parent: node.parentNode, next: node.nextSibling });
            if (node instanceof Element) {
              this.#rememberControl(node);
              for (const button of node.querySelectorAll("button")) this.#rememberControl(button);
            }
          }
        }
        appendSlickContent(dotItem, content);
        dot.appendChild(dotItem);
      }

      const target = this.#options.appendDots;
      const appendDotsTarget = (target ? resolveElements(target)[0] : undefined) ?? slider;
      appendDotsTarget.appendChild(dot);

      dot.querySelector("li")?.classList.add("slick-active");
    }
  }

  #buildOut(rebuilding: boolean): void {
    const slider = this.#root;
    const slideSelector = this.#options.slide + ":not(.slick-cloned)";
    this.#allSlides = directChildrenMatching(slider, slideSelector);
    const slides = this.#filteredSlides();
    if (this.#destroyRequested) return;

    this.#rememberSlideAttributes(this.#allSlides);
    addClassName(slides, "slick-slide");
    this.#slides = slides;
    this.#slideCount = slides.length;
    if (rebuilding) {
      const lastIndex = this.#slideCount - (this.#options.infinite ? 1 : this.#options.slidesToShow);
      this.#currentSlide = this.#slideCount <= this.#options.slidesToShow
        ? 0
        : Math.max(0, Math.min(this.#currentSlide, lastIndex));
    }

    for (const [index, slide] of slides.entries()) {
      setElementAttribute(slide, "data-slick-index", index);
    }

    slider.classList.add("slick-slider");

    const slideTrack = document.createElement("div");
    slideTrack.className = "slick-track";
    this.#slideTrack = slideTrack;
    slider.insertBefore(slideTrack, this.#allSlides[0] ?? null);
    slideTrack.append(...slides);
    for (const slide of this.#allSlides) {
      if (slide.parentNode === slider) slide.remove();
    }

    const list = document.createElement("div");
    this.#list = list;
    list.className = "slick-list";
    slider.insertBefore(list, slideTrack);
    list.appendChild(slideTrack);
    slideTrack.style.opacity = "0";

    this.#setupInfinite();
    if (this.#destroyRequested) return;
    this.#buildArrows();
    this.#buildDots();
    if (this.#destroyRequested) return;
    this.#updateDots();
    this.#setSlideClasses(
      typeof this.#currentSlide === "number" ? this.#currentSlide : 0,
    );

    if (this.#options.draggable === true) list.classList.add("draggable");
  }

  #buildRows(): void {
    const slider = this.#root;
    if (!slider || this.#options.rows <= 0) return;
    this.#gridBuilt = true;

    const newSlides = document.createDocumentFragment();
    const originalSlides = directChildrenMatching(slider);
    const slidesPerSection = this.#options.slidesPerRow * this.#options.rows;
    const numOfSlides = Math.ceil(originalSlides.length / slidesPerSection);
    const slideWidth = 100 / this.#options.slidesPerRow + "%";

    for (let sectionIndex = 0; sectionIndex < numOfSlides; sectionIndex += 1) {
      const slide = document.createElement("div");
      const contents: HTMLElement[] = [];
      this.#rowContents.set(slide, contents);

      for (let rowIndex = 0; rowIndex < this.#options.rows; rowIndex += 1) {
        const row = document.createElement("div");

        for (
          let columnIndex = 0;
          columnIndex < this.#options.slidesPerRow;
          columnIndex += 1
        ) {
          const targetIndex =
            sectionIndex * slidesPerSection +
            (rowIndex * this.#options.slidesPerRow + columnIndex);
          const targetSlide = originalSlides[targetIndex] as
            | HTMLElement
            | undefined;
          if (!targetSlide) continue;

          this.#rowStyles.set(targetSlide, targetSlide.getAttribute("style"));
          targetSlide.style.width = slideWidth;
          targetSlide.style.display = "inline-block";
          row.appendChild(targetSlide);
          contents.push(targetSlide);
        }

        slide.appendChild(row);
      }

      newSlides.appendChild(slide);
    }

    slider.replaceChildren(newSlides);
  }

  #checkResponsive(initial = false): void {
    let breakpoint: number | null | undefined;
    this.#runSetup(() => {
      if (!this.#updateBreakpoint(initial)) return;
      breakpoint = this.#activeBreakpoint;
      if (!this.#destroyRequested) this.#rebuild(initial);
    });
    if (!initial && breakpoint !== undefined) fireEvent(this.#root, "breakpoint", [this, breakpoint]);
  }

  #updateBreakpoint(initial = false): boolean {
    const sliderWidth = getContentWidth(this.#root);
    const windowWidth = window.innerWidth;
    const respondTo = this.#baseOptions.respondTo;
    const width = respondTo === "slider" ? sliderWidth
      : respondTo === "min" ? Math.min(windowWidth, sliderWidth) : windowWidth;
    let target: number | null = null;
    for (const breakpoint of this.#breakpoints) {
      if (this.#baseOptions.mobileFirst ? width > breakpoint : width < breakpoint) target = breakpoint;
    }
    if (target === this.#activeBreakpoint) return false;

    this.#activeBreakpoint = target;
    if (target !== null && this.#breakpointSettings.get(target) === "unslick") {
      fireEvent(this.#root, "unslick", [this, target]);
      this.#destroyRequested = true;
      return true;
    }
    this.#computeOptions();
    if (initial) this.#currentSlide = this.#options.initialSlide;
    return true;
  }

  #goToRelative(direction: "next" | "previous"): void {
    if (!(this.#slideCount > this.#options.slidesToShow)) return;

    const step = this.#options.slidesToScroll;
    const indexOffset = this.#slideCount % step !== 0
      ? 0
      : (this.#slideCount - this.#currentSlide) % step;

    const offset = direction === "previous"
      ? -(indexOffset === 0 ? step : this.#options.slidesToShow - indexOffset)
      : indexOffset === 0 ? step : indexOffset;
    this.#slideHandler(this.#currentSlide + offset, false);
  }

  #goToIndex(index: number, dontAnimate?: boolean): void {
    const target = index === 0 ? 0 : index || -this.#options.slidesToScroll;
    this.#slideHandler(this.#checkNavigable(target), false, dontAnimate);
  }

  #checkNavigable(index: number): number {
    const navigables = this.#getNavigableIndexes();
    let prevNavigable = 0;
    if (index > navigables[navigables.length - 1]) {
      index = navigables[navigables.length - 1];
    } else {
      for (const n in navigables) {
        if (index < navigables[Number(n)]) {
          index = prevNavigable;
          break;
        }
        prevNavigable = navigables[Number(n)];
      }
    }
    return index;
  }

  #clickHandler(event: Event): void {
    if (this.#shouldClick === false) {
      event.stopImmediatePropagation();
      event.stopPropagation();
      event.preventDefault();
    }
  }

  destroy(): void {
    if (this.#setupActions) {
      this.#destroyRequested = true;
      return;
    }
    this.#teardown(false);
  }

  #teardown(refresh: boolean, rollback = false): void {
    if (this.#unslicked) return;
    if (!refresh) {
      this.#unslicked = true;
      this.#instanceEvents?.abort();
      this.#instanceEvents = null;
      for (const controller of this.#pendingLazyRequests.values()) controller.abort();
      this.#pendingLazyRequests.clear();
    }
    this.#unload(false);
    this.#cancelAnimations();
    clearTimeout(this.#windowDelay);
    this.#touchObject = {};

    for (const slide of this.#allSlides) this.#restoreSlide(slide, rollback);
    for (const [slide, style] of this.#rowStyles) setElementAttribute(slide, "style", style);
    this.#rowStyles.clear();

    // Unmanaged children can anchor the order, but normal teardown only
    // restores nodes that the carousel moved out of the root.
    const managed = new Set<Node>(this.#allSlides);
    let next: Node | null = null;
    for (let i = this.#rootNodes.length - 1; i >= 0; i--) {
      const node = this.#rootNodes[i];
      if (node.parentNode !== this.#root) {
        if (!rollback && !this.#gridBuilt && !managed.has(node)) continue;
        this.#root.insertBefore(node, next);
      }
      next = node;
    }
    for (const slide of this.#rowContents.keys()) slide.remove();
    this.#rowContents.clear();
    this.#gridBuilt = false;
    this.#slideTrack?.remove();
    this.#list?.remove();
    this.#shortCenterAdaptiveHeight = false;
    this.#allSlides = [];

    this.#slideAttributes = new WeakMap();
    this.#restoreDirection();
    removeClassName([this.#root], "slick-slider slick-initialized slick-dotted slick-vertical slick-loading");
    if (rollback || !this.#root.classList.length) {
      setElementAttribute(this.#root, "class", this.#originalRootClass);
    } else if (this.#originalRootClass?.split(/\s+/).includes("slick-loading")) {
      this.#root.classList.add("slick-loading");
    }

    if (!refresh) {
      if (instances.get(this.#root) === this) instances.delete(this.#root);
      if ((this.#root as SlickElement).slick === this) delete (this.#root as SlickElement).slick;
      this.#rootNodes = [];
      this.#filter = null;
      if (!rollback) fireEvent(this.#root, "destroy", [this]);
    }
  }

  #restoreSlide(slide: HTMLElement, rollback = false): void {
    const attributes = this.#slideAttributes.get(slide);
    if (!attributes) return;
    removeClassName([slide], "slick-slide slick-active slick-center slick-visible slick-current");
    for (const [i, name] of SLIDE_ATTRIBUTES.entries()) {
      const value = attributes[i];
      if (name === "class" && !rollback && slide.classList.length) continue;
      if (slide.getAttribute(name) !== value) setElementAttribute(slide, name, value);
    }
    for (const descendant of slide.querySelectorAll(ADA_FOCUSABLE_SELECTOR)) {
      if (descendant.closest(".slick-slider") !== slide.closest(".slick-slider")) continue;
      const tabIndex = this.#descendantTabIndexes.get(descendant);
      if (tabIndex !== undefined) {
        setElementAttribute(descendant, "tabindex", tabIndex);
        this.#descendantTabIndexes.delete(descendant);
      }
    }
  }

  #fadeSlide(slideIndex: number, callback: () => void): void {
    const slide = this.#slideAt(slideIndex);
    if (!slide) {
      callback?.();
      return;
    }

    if (this.#options.useCSS === false) {
      slide.style.zIndex = String(this.#options.zIndex);
      this.#animateElement(slide, "opacity", 1, callback);
      return;
    }
    if (this.#options.speed <= 0) {
      slide.style.zIndex = String(this.#options.zIndex);
      slide.style.opacity = "1";
      callback?.();
      return;
    }

    this.#setMotionTransition(slide, "opacity");
    slide.style.opacity = "1";
    slide.style.zIndex = String(this.#options.zIndex);
    this.#schedule(callback, this.#options.speed);
  }

  #fadeSlideOut(slideIndex: number): void {
    const slide = this.#slideAt(slideIndex);
    if (!slide) return;

    if (this.#options.useCSS === false) {
      slide.style.zIndex = String(this.#options.zIndex - 2);
      this.#animateElement(slide, "opacity", 0);
      return;
    }
    if (this.#options.speed <= 0) {
      slide.style.opacity = "0";
      slide.style.zIndex = String(this.#options.zIndex - 2);
      return;
    }

    this.#setMotionTransition(slide, "opacity");
    slide.style.opacity = "0";
    slide.style.zIndex = String(this.#options.zIndex - 2);
  }

  filterSlides(filter: SlickFilter): void {
    this.slickFilter(filter);
  }
  slickFilter(filter: SlickFilter): void {
    if (this.#deferMutation(() => this.slickFilter(filter)) || filter == null) return;
    this.#runSetup(() => {
      // Grid sections are rebuilt. Track node selections by the cells they contain.
      this.#filter = typeof filter === "string" || typeof filter === "function"
        ? filter
        : new Set(Array.from(filter).flatMap((element) => this.#rowContents.get(element) ?? [element]));
      this.#unload();
      this.#applyFilter();
      this.#reinit();
    });
  }

  #filteredSlides(): HTMLElement[] {
    const filter = this.#filter;
    if (filter === null) return this.#allSlides.slice();
    if (typeof filter === "function") {
      return this.#allSlides.filter((slide, index) => !this.#destroyRequested && filter.call(slide, index, slide));
    }
    if (typeof filter === "string") return this.#allSlides.filter((slide) => slide.matches(filter));
    return this.#allSlides.filter((slide) =>
      (this.#rowContents.get(slide) ?? [slide]).some((element) => filter.has(element)),
    );
  }

  #applyFilter(): void {
    const track = this.#slideTrack;
    if (!track) return;
    this.#slides = this.#filteredSlides();
    const visible = new Set(this.#slides);
    for (const slide of this.#allSlides) {
      if (!visible.has(slide)) slide.remove();
    }
    let next: HTMLElement | null = null;
    for (let i = this.#slides.length - 1; i >= 0; i--) {
      const slide = this.#slides[i];
      if (slide.parentNode !== track || slide.nextElementSibling !== next) {
        track.insertBefore(slide, next);
      }
      next = slide;
    }
  }

  #focusHandlerIn(event: Event): void {
    if (!this.#options.pauseOnFocus) return;
    const target = event.target;
    this.#schedule(() => {
      if (this.#options.pauseOnFocus && target === document.activeElement) {
        this.#focussed = true;
        this.#autoPlay();
      }
    }, 0);
  }
  #focusHandlerOut(): void {
    if (this.#options.pauseOnFocus) {
      this.#focussed = false;
      this.#autoPlay();
    }
  }
  getCurrent(): number {
    return this.#currentSlide;
  }
  slickCurrentSlide(): number {
    return this.#currentSlide;
  }

  #getDotCount(): number {
    let breakPoint = 0,
      counter = 0,
      pagerQty = 0;
    // Guard against non-positive counts, which made Slick 1.8.1 loop forever.
    const step = Math.max(
      1,
      this.#options.slidesToScroll <= this.#options.slidesToShow
        ? this.#options.slidesToScroll
        : this.#options.slidesToShow,
    );
    const scroll = Math.max(1, this.#options.slidesToScroll);
    if (this.#options.infinite === true) {
      if (this.#slideCount <= this.#options.slidesToShow) {
        ++pagerQty;
      } else {
        while (breakPoint < this.#slideCount) {
          ++pagerQty;
          breakPoint = counter + scroll;
          counter += step;
        }
      }
    } else if (this.#options.centerMode === true) {
      pagerQty = this.#slideCount;
    } else if (!this.#options.asNavFor) {
      pagerQty =
        1 +
        Math.ceil(
          (this.#slideCount - this.#options.slidesToShow) /
            scroll,
        );
    } else {
      while (breakPoint < this.#slideCount) {
        ++pagerQty;
        breakPoint = counter + scroll;
        counter += step;
      }
    }
    return pagerQty - 1;
  }

  /** Match Slick 2.0 center-mode geometry while retaining the configured count. */
  #effectiveSlidesToShow(): number {
    const { centerMode, slidesToShow } = this.#options;
    return centerMode && this.#slideCount > 0 && this.#slideCount <= slidesToShow
      ? this.#slideCount
      : slidesToShow;
  }

  #getLeft(slideIndex: number): number {
    const slidesToShow = this.#effectiveSlidesToShow();
    let targetLeft: number,
      verticalHeight: number,
      verticalOffset = 0,
      targetSlide: HTMLElement | undefined,
      coef: number;

    this.#slideOffset = 0;
    verticalHeight = getOuterHeight(
      this.#slides[0],
      true,
    );

    if (this.#options.infinite === true) {
      if (this.#slideCount > slidesToShow) {
        this.#slideOffset = this.#slideWidth * slidesToShow * -1;
        coef = -1;
        if (
          this.#options.vertical === true &&
          this.#options.centerMode === true
        ) {
          if (slidesToShow === 2) coef = -1.5;
          else if (slidesToShow === 1) coef = -2;
        }
        verticalOffset = verticalHeight * slidesToShow * coef;
      }
      if (this.#slideCount % this.#options.slidesToScroll !== 0) {
        if (
          slideIndex + this.#options.slidesToScroll > this.#slideCount &&
          this.#slideCount > slidesToShow
        ) {
          if (slideIndex > this.#slideCount) {
            this.#slideOffset =
              (slidesToShow - (slideIndex - this.#slideCount)) *
              this.#slideWidth *
              -1;
            verticalOffset =
              (slidesToShow - (slideIndex - this.#slideCount)) *
              verticalHeight *
              -1;
          } else {
            this.#slideOffset =
              (this.#slideCount % this.#options.slidesToScroll) *
              this.#slideWidth *
              -1;
            verticalOffset =
              (this.#slideCount % this.#options.slidesToScroll) *
              verticalHeight *
              -1;
          }
        }
      }
    } else {
      if (slideIndex + slidesToShow > this.#slideCount) {
        this.#slideOffset =
          (slideIndex + slidesToShow - this.#slideCount) *
          this.#slideWidth;
        verticalOffset =
          (slideIndex + slidesToShow - this.#slideCount) *
          verticalHeight;
      }
    }

    if (this.#slideCount <= slidesToShow) {
      this.#slideOffset = 0;
      verticalOffset = 0;
    }

    if (
      this.#options.centerMode === true &&
      this.#slideCount <= slidesToShow
    ) {
      this.#slideOffset =
        (this.#slideWidth * Math.floor(slidesToShow)) / 2 -
        (this.#slideWidth * this.#slideCount) / 2;
    } else if (
      this.#options.centerMode === true &&
      this.#options.infinite === true
    ) {
      this.#slideOffset +=
        this.#slideWidth * Math.floor(slidesToShow / 2) -
        this.#slideWidth;
    } else if (this.#options.centerMode === true) {
      this.#slideOffset = 0;
      this.#slideOffset +=
        this.#slideWidth * Math.floor(slidesToShow / 2);
    }

    if (this.#options.vertical === false) {
      targetLeft = slideIndex * this.#slideWidth * -1 + this.#slideOffset;
    } else {
      targetLeft = slideIndex * verticalHeight * -1 + verticalOffset;
      // When all slides fit, the list padding frames the whole track.
      if (this.#options.centerMode === true && this.#slideCount > slidesToShow) {
        const centerPadding = getComputedPaddingTop(
          this.#list,
        );
        targetLeft +=
          slidesToShow % 2 === 0 ? centerPadding : -centerPadding;
      }
    }

    if (this.#options.variableWidth === true) {
      const trackSlides = directTrackSlides(this.#slideTrack, ".slick-slide");
      const slideTrack = this.#slideTrack;
      const list = this.#list;

      if (
        this.#slideCount <= slidesToShow ||
        this.#options.infinite === false
      ) {
        targetSlide = trackSlides[slideIndex];
      } else {
        targetSlide = trackSlides[slideIndex + slidesToShow];
      }
      let targetSlideEl = targetSlide as HTMLElement | undefined;

      if (this.#options.rtl === true) {
        if (targetSlideEl) {
          targetLeft =
            (getContentWidth(slideTrack) -
              targetSlideEl.offsetLeft -
              getContentWidth(targetSlideEl)) *
            -1;
        } else {
          targetLeft = 0;
        }
      } else {
        targetLeft = targetSlideEl ? targetSlideEl.offsetLeft * -1 : 0;
      }

      if (this.#options.centerMode === true) {
        if (
          this.#slideCount <= slidesToShow ||
          this.#options.infinite === false
        ) {
          targetSlide = trackSlides[slideIndex];
        } else {
          targetSlide = trackSlides[slideIndex + slidesToShow + 1];
        }
        targetSlideEl = targetSlide as HTMLElement | undefined;
        if (this.#options.rtl === true) {
          if (targetSlideEl) {
            targetLeft =
              (getContentWidth(slideTrack) -
                targetSlideEl.offsetLeft -
                getContentWidth(targetSlideEl)) *
              -1;
          } else {
            targetLeft = 0;
          }
        } else {
          targetLeft = targetSlideEl ? targetSlideEl.offsetLeft * -1 : 0;
        }
        targetLeft +=
          (getContentWidth(list) - getOuterWidth(targetSlideEl)) / 2;
      }
    }

    return targetLeft;
  }

  // mutable property used by getLeft
  #slideOffset = 0;

  getOption<K extends keyof SlickOptions>(option: K): SlickOptions[K] {
    return this.#options[option];
  }
  slickGetOption<K extends keyof SlickOptions>(option: K): SlickOptions[K] {
    return this.#options[option];
  }

  #getNavigableIndexes(): number[] {
    let breakPoint = 0,
      counter = 0,
      max: number;
    const indexes: number[] = [];
    if (this.#options.infinite === false) {
      max = this.#slideCount;
    } else {
      breakPoint = this.#options.slidesToScroll * -1;
      counter = this.#options.slidesToScroll * -1;
      max = this.#slideCount * 2;
    }
    // Guard against non-positive counts, which made Slick 1.8.1 loop forever.
    const step = Math.max(
      1,
      this.#options.slidesToScroll <= this.#options.slidesToShow
        ? this.#options.slidesToScroll
        : this.#options.slidesToShow,
    );
    while (breakPoint < max) {
      indexes.push(breakPoint);
      breakPoint = counter + this.#options.slidesToScroll;
      counter += step;
    }
    return indexes;
  }

  getSlick(): SlickInstance {
    return this;
  }

  #getSlideCount(): number {
    let slidesTraversed: number,
      swipedSlide: HTMLElement | undefined,
      swipeTarget: number,
      centerOffset: number;
    const list = this.#list;
    const trackSlides = directTrackSlides(this.#slideTrack, ".slick-slide");

    centerOffset =
      this.#options.centerMode === true
        ? Math.floor(getContentWidth(list) / 2)
        : 0;
    swipeTarget = (this.#swipeLeft ?? 0) * -1 + centerOffset;
    if (this.#options.swipeToSlide === true) {
      for (const slide of trackSlides) {
        let slideOuterWidth, slideOffset, slideRightBoundary;
        slideOuterWidth = getOuterWidth(slide);
        slideOffset = slide.offsetLeft;
        if (this.#options.centerMode !== true)
          slideOffset += slideOuterWidth / 2;
        slideRightBoundary = slideOffset + slideOuterWidth;
        if (swipeTarget < slideRightBoundary) {
          swipedSlide = slide;
          break;
        }
      }

      const swipedIndex = parseInt(
        swipedSlide?.getAttribute("data-slick-index") ??
          String(this.#currentSlide),
        10,
      );
      slidesTraversed =
        Math.abs(
          (Number.isNaN(swipedIndex) ? this.#currentSlide : swipedIndex) -
            this.#currentSlide,
        ) || 1;
      return slidesTraversed;
    } else {
      return this.#options.slidesToScroll;
    }
  }

  goTo(slide: number, dontAnimate?: boolean): void {
    if (this.#deferMutation(() => this.goTo(slide, dontAnimate))) return;
    this.#goToIndex(parseInt(String(slide), 10), dontAnimate);
  }
  slickGoTo(slide: number, dontAnimate?: boolean): void {
    this.goTo(slide, dontAnimate);
  }

  #init(creation = false): void {
    this.#root.classList.add("slick-initialized");
    this.#buildRows();
    this.#buildOut(!creation);
    if (this.#destroyRequested) return;
    this.#setProps();
    this.#startLoad();
    this.#loadSlider();
    if (this.#destroyRequested) return;
    this.#initializeControlEvents();
    this.#initializeBuildEvents();
    this.#initializeInstanceEvents();
    if (document.readyState !== "loading") this.#position();
    if (this.#destroyRequested) return;
    this.#updateArrows();
    this.#updateDots();
    const build = this.#buildEvents;
    if (creation) this.#checkResponsive(true);
    if (this.#destroyRequested) return;
    if (build === this.#buildEvents) this.#initializeFocusEvents();
    if (this.#options.accessibility === true) this.#initADA();
    this.#paused = !this.#options.autoplay;
    this.#autoPlay();
  }

  #initADA(): void {
    const numDotGroups = directDotItems(this.#dots).length;
    const tabControlIndexes = this.#getNavigableIndexes().filter(
      (val) => val >= 0 && val < this.#slideCount,
    );
    const originalSlides = this.#slides;
    const clonedSlides = directTrackSlides(this.#slideTrack, ".slick-cloned");
    const allSlides = originalSlides.concat(clonedSlides);
    const activeSlides = directTrackSlides(this.#slideTrack, ".slick-active");

    this.#clearFocusIfSlideWillBeHidden(activeSlides);

    const activeSlideSet = new Set(activeSlides);
    const hiddenSlides = allSlides.filter(
      (slide) => !activeSlideSet.has(slide),
    );

    setAttributesOnElements(hiddenSlides, {
      "aria-hidden": "true",
      tabindex: "-1",
    });
    this.#setDescendantTabIndex(hiddenSlides, "-1");
    setAttributesOnElements(activeSlides, { "aria-hidden": "false" });

    if (this.#dots !== null) {
      for (const [i, slide] of originalSlides.entries()) {
        const slideControlIndex = tabControlIndexes.indexOf(i);
        setElementAttributes(slide, {
          role: "tabpanel",
          id: "slick-slide" + this.#instanceUid + i,
          tabindex: -1,
        });
        if (slideControlIndex !== -1) {
          const ariaButtonControl =
            "slick-slide-control" + this.#instanceUid + slideControlIndex;
          if (document.getElementById(ariaButtonControl)) {
            setElementAttributes(slide, {
              "aria-describedby": ariaButtonControl,
            });
          }
        }
      }

      const dots = this.#dots;
      if (dots) {
        setElementAttribute(dots, "role", "tablist");
        const dotItems = directDotItems(this.#dots);

        for (const [i, dotItem] of dotItems.entries()) {
          const mappedSlideIndex = tabControlIndexes[i];
          setElementAttributes(dotItem, { role: "presentation" });
          const button = dotItem.querySelector("button");
          if (!button) continue;

          setElementAttributes(button, {
            role: "tab",
            id: "slick-slide-control" + this.#instanceUid + i,
            "aria-controls":
              "slick-slide" + this.#instanceUid + mappedSlideIndex,
            "aria-label": i + 1 + " / " + numDotGroups,
            "aria-selected": null,
            tabindex: "-1",
          });
        }

        const currentButton = dotItems
          .find((item) => item.classList.contains("slick-active"))
          ?.querySelector("button");
        if (currentButton) {
          setElementAttributes(currentButton, {
            "aria-selected": "true",
            tabindex: "0",
          });
        }
      }
    }

    for (
      let i = this.#currentSlide, max = i + this.#options.slidesToShow;
      i < max;
      i++
    ) {
      const slide = originalSlides[i];
      if (!slide) continue;

      if (this.#options.focusOnChange) {
        setElementAttributes(slide, { tabindex: "0" });
      } else {
        slide.removeAttribute("tabindex");
      }
    }

    this.#activateADA();
  }

  #initializeInstanceEvents(): void {
    if (this.#instanceEvents) return;
    this.#instanceEvents = new AbortController();
    const { signal } = this.#instanceEvents;
    document.addEventListener("visibilitychange", () => this.#visibility(), { signal });
    window.addEventListener("orientationchange", () => this.#orientationChange(), { signal });
    window.addEventListener("resize", () => this.#resize(), { signal });
    const setPosition = () => this.#position();
    window.addEventListener("load", setPosition, { signal });
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", setPosition, { signal, once: true });
    }
  }

  #initializeControlEvents(): void {
    this.#controlEvents = new AbortController();
    const { signal } = this.#controlEvents;
    const keydown = (event: Event) => this.#keyHandler(event as KeyboardEvent);

    if (this.#options.arrows === true && this.#slideCount > this.#options.slidesToShow) {
      const bindArrows = (arrows: Element[], direction: "previous" | "next") => {
        for (const arrow of arrows) {
          arrow.addEventListener("click", (event) => {
            if (arrow.matches("a")) event.preventDefault();
            this.#goToRelative(direction);
          }, { signal });
          if (this.#options.accessibility === true) {
            arrow.addEventListener("keydown", keydown, { signal });
          }
        }
      };
      bindArrows(this.#prevArrow, "previous");
      bindArrows(this.#nextArrow, "next");
    }

    const dots = this.#dots;
    if (!dots || this.#options.dots !== true || this.#slideCount <= this.#options.slidesToShow) return;
    for (const item of directDotItems(dots)) {
      item.addEventListener("click", () => {
        this.#goToIndex(elementSiblingIndex(item) * this.#options.slidesToScroll);
        (item.firstElementChild as HTMLElement | null)?.focus?.();
      }, { signal });
      if (this.#options.pauseOnDotsHover === true) {
        item.addEventListener("mouseenter", () => this.#interrupt(true), { signal });
        item.addEventListener("mouseleave", () => this.#interrupt(false), { signal });
      }
    }
    if (this.#options.accessibility === true) {
      dots.addEventListener("keydown", keydown, { signal });
    }
  }

  #initializeBuildEvents(): void {
    this.#buildEvents = new AbortController();
    const { signal } = this.#buildEvents;
    const list = this.#list;
    const track = this.#slideTrack;
    if (!list || !track) return;

    if (this.#options.pauseOnHover) {
      list.addEventListener("mouseenter", () => this.#interrupt(true), { signal });
      list.addEventListener("mouseleave", () => this.#interrupt(false), { signal });
    }
    const start = (event: Event) => this.#swipeStart(event);
    const move = (event: Event) => this.#swipeMove(event);
    const end = (event: Event) => this.#swipeEnd(event);
    for (const type of ["touchstart", "mousedown"]) list.addEventListener(type, start, { signal });
    for (const type of ["touchmove", "mousemove"]) list.addEventListener(type, move, { signal });
    for (const type of ["touchend", "mouseup", "touchcancel", "mouseleave"]) {
      list.addEventListener(type, end, { signal });
    }
    list.addEventListener("click", (event) => this.#clickHandler(event), { signal });
    if (this.#options.accessibility === true) {
      list.addEventListener("keydown", (event) => this.#keyHandler(event), { signal });
    }
    if (this.#options.focusOnSelect === true) {
      const select = (event: Event) => this.#selectHandler(event);
      for (const slide of directTrackSlides(track)) slide.addEventListener("click", select, { signal });
    }
    const preventDrag = (event: Event) => event.preventDefault();
    for (const target of track.querySelectorAll(':not([draggable="true"])')) {
      target.addEventListener("dragstart", preventDrag, { signal });
    }
  }

  #initializeFocusEvents(): void {
    const signal = this.#buildEvents?.signal;
    if (!signal) return;
    // Focus and blur do not bubble. Focusin and focusout reach the root.
    this.#root.addEventListener("focusin", (event) => this.#focusHandlerIn(event), { signal });
    this.#root.addEventListener("focusout", () => this.#focusHandlerOut(), { signal });
  }

  #initUI(): void {
    const prevArrowElements = this.#prevArrow;
    const nextArrowElements = this.#nextArrow;
    const dotsElement = this.#dots;

    if (
      this.#options.arrows === true &&
      this.#slideCount > this.#options.slidesToShow
    ) {
      for (const element of prevArrowElements.concat(nextArrowElements)) {
        if (getComputedStyle(element).display === "none") {
          (element as HTMLElement).style.display = "";
        }
      }
    }
    if (
      this.#options.dots === true &&
      this.#slideCount > this.#options.slidesToShow
    ) {
      if (dotsElement && getComputedStyle(dotsElement).display === "none") {
        dotsElement.style.display = "";
      }
    }
  }

  #keyHandler(event: KeyboardEvent): void {
    const owner = closestMatchingElement(event.target, ".slick-slider");
    if (owner && owner !== this.element) return;
    if (!(event.target instanceof Element) || !event.target.matches("textarea, input, select")) {
      if (event.keyCode === 37 && this.#options.accessibility === true) {
        this.#goToRelative(this.#options.rtl === true ? "next" : "previous");
      } else if (event.keyCode === 39 && this.#options.accessibility === true) {
        this.#goToRelative(this.#options.rtl === true ? "previous" : "next");
      }
    }
  }

  #fadeLazyImage(image: HTMLImageElement, build: AbortController): void {
    const transition = image.style.transition;
    image.style.opacity = "0";
    // Establish the starting opacity before the browser applies the transition.
    void getComputedStyle(image).opacity;
    image.style.transition = "opacity 200ms " + this.#options.cssEase;
    image.style.opacity = "1";
    const restore = () => { image.style.transition = transition; };
    build.signal.addEventListener("abort", restore, { once: true });
    this.#schedule(() => {
      if (build.signal.aborted) return;
      build.signal.removeEventListener("abort", restore);
      restore();
    }, 200);
  }

  #startLazyLoading(): void {
    const build = this.#buildEvents;
    if (this.#constructing || !build || build === this.#lazyBuild) return;
    this.#lazyBuild = build;
    if (this.#options.lazyLoad === "progressive") this.#progressiveLazyLoad();
    else if (this.#options.lazyLoad === "ondemand" || this.#options.lazyLoad === "anticipated") this.#lazyLoad();
  }

  #loadLazyImage(image: HTMLImageElement, progressive: boolean, attempt = 1): void {
    const build = this.#buildEvents;
    const source = image.getAttribute("data-lazy");
    if (!build || !source) return;

    const active = () => !build.signal.aborted && this.#root.contains(image);
    const notify = (request: LazyRequest) => {
      if (!active()) return;
      if (request.status === "loaded") {
        clearLazyAttributes(image);
        if (!progressive) {
          this.#fadeLazyImage(image, build);
        } else if (this.#options.adaptiveHeight) {
          this.#position();
        }
        if (!active()) return;
        fireEvent(this.#root, "lazyLoaded", [this, image, source]);
      } else {
        if (progressive && attempt < 3) {
          this.#schedule(() => {
            if (active()) this.#loadLazyImage(image, true, attempt + 1);
          }, 500);
          return;
        }
        image.removeAttribute("data-lazy");
        image.classList.remove("slick-loading");
        image.classList.add("slick-lazyload-error");
        fireEvent(this.#root, "lazyLoadError", [this, image, source]);
      }
      if (progressive && active()) this.#progressiveLazyLoad();
    };

    const previous = this.#lazyImages.get(image);
    if (previous?.source === source && !(previous.status === "failed" && attempt > 1)) {
      previous.notify = () => notify(previous);
      if (previous.status !== "loading") previous.notify();
      return;
    }

    this.#pendingLazyRequests.get(image)?.abort();
    const controller = new AbortController();
    const request: LazyRequest = { source, status: "loading", notify: () => notify(request) };
    this.#lazyImages.set(image, request);
    this.#pendingLazyRequests.set(image, controller);

    const finish = (status: "loaded" | "failed") => {
      controller.abort();
      this.#pendingLazyRequests.delete(image);
      request.status = status;
      request.notify();
    };
    image.addEventListener("load", () => finish("loaded"), { signal: controller.signal });
    image.addEventListener("error", () => finish("failed"), { signal: controller.signal });
    if (!image.hasAttribute("src")) image.classList.add("slick-loading");

    const sizes = image.getAttribute("data-sizes") || this.#root.getAttribute("data-sizes");
    const srcset = image.getAttribute("data-srcset");
    const hasSource = image.getAttribute("src") === source &&
      (!srcset || image.getAttribute("srcset") === srcset);
    if (hasSource && attempt === 1) {
      if (image.complete) finish(image.naturalWidth > 0 ? "loaded" : "failed");
      return;
    }
    if (srcset) {
      if (sizes) image.setAttribute("sizes", sizes);
      if (image.getAttribute("srcset") !== srcset) image.setAttribute("srcset", srcset);
    }
    image.setAttribute("src", source);
  }

  #lazyLoad(): void {
    let loadRange: Element[], cloneRange: Element[], rangeStart: number, rangeEnd: number;
    const root = this.#root;
    const loadImages = (scopes: Element[]) => {
      for (const scope of scopes) {
        for (const image of scope.querySelectorAll<HTMLImageElement>("img[data-lazy]")) {
          this.#loadLazyImage(image, false);
        }
      }
    };

    if (this.#options.centerMode === true) {
      if (this.#options.infinite === true) {
        rangeStart = this.#currentSlide + (this.#options.slidesToShow / 2 + 1);
        rangeEnd = rangeStart + this.#options.slidesToShow + 2;
      } else {
        rangeStart = Math.max(
          0,
          this.#currentSlide - (this.#options.slidesToShow / 2 + 1),
        );
        rangeEnd = 2 + (this.#options.slidesToShow / 2 + 1) + this.#currentSlide;
      }
    } else {
      rangeStart = this.#options.infinite
        ? this.#options.slidesToShow + this.#currentSlide
        : this.#currentSlide;
      rangeEnd = Math.ceil(rangeStart + this.#options.slidesToShow);
      if (this.#options.fade === true) {
        if (rangeStart > 0) rangeStart--;
        if (rangeEnd <= this.#slideCount) rangeEnd++;
      }
    }

    loadRange = Array.from(root.querySelectorAll(".slick-slide")).slice(rangeStart, rangeEnd);

    if (this.#options.lazyLoad === "anticipated") {
      let prevSlide = rangeStart - 1,
        nextSlide = rangeEnd;
      const allSlides = Array.from(root.querySelectorAll(".slick-slide"));
      for (let i = 0; i < this.#options.slidesToScroll; i++) {
        if (prevSlide < 0) prevSlide = this.#slideCount - 1;
        const previous = allSlides[prevSlide < 0 ? allSlides.length + prevSlide : prevSlide];
        const next = allSlides[nextSlide];
        if (previous && !loadRange.includes(previous)) loadRange.push(previous);
        if (next && !loadRange.includes(next)) loadRange.push(next);
        prevSlide--;
        nextSlide++;
      }
    }

    loadImages(loadRange);

    if (this.#slideCount <= this.#options.slidesToShow) {
      cloneRange = Array.from(root.querySelectorAll(".slick-slide"));
      loadImages(cloneRange);
    } else if (
      this.#currentSlide >=
      this.#slideCount - this.#options.slidesToShow
    ) {
      cloneRange = Array.from(root.querySelectorAll(".slick-cloned"))
        .slice(0, this.#options.slidesToShow);
      loadImages(cloneRange);
    } else if (this.#currentSlide === 0) {
      cloneRange = Array.from(root.querySelectorAll(".slick-cloned"))
        .slice(this.#options.slidesToShow * -1);
      loadImages(cloneRange);
    }
  }

  #progressiveLazyLoad(): void {
    const image = this.#root.querySelector<HTMLImageElement>("img[data-lazy]");
    if (image) this.#loadLazyImage(image, true);
    else fireEvent(this.#root, "allImagesLoaded", [this]);
  }

  #loadSlider(): void {
    const slideTrack = this.#slideTrack;
    const slider = this.#root;

    this.#position();
    if (this.#destroyRequested) return;
    if (slideTrack) {
      slideTrack.style.opacity = "1";
    }
    slider?.classList.remove("slick-loading");
    this.#initUI();
  }

  next(): void {
    if (this.#deferMutation(() => this.next())) return;
    this.#goToRelative("next");
  }
  slickNext(): void {
    this.next();
  }

  #orientationChange(): void {
    this.#checkResponsive();
    this.#position();
  }

  pause(): void {
    if (this.#deferMutation(() => this.pause())) return;
    this.#autoPlayClear();
    this.#paused = true;
  }
  slickPause(): void {
    this.pause();
  }

  play(): void {
    if (this.#deferMutation(() => this.play())) return;
    this.#baseOptions = mergeOptions(this.#baseOptions, { autoplay: true });
    this.#computeOptions();
    this.#paused = false;
    this.#focussed = false;
    this.#interrupted = false;
    this.#autoPlay();
  }
  slickPlay(): void {
    this.play();
  }

  #startMotion(index: number): SlideMotion {
    const motion = { index, done: false, settled: false };
    this.#motions.push(motion);
    this.#motion = motion;
    if (!this.#options.useCSS) this.#clearMotionTransitions();
    return motion;
  }

  #completeMotion(motion: SlideMotion): void {
    if (this.#destroyRequested || !this.#motions.includes(motion)) return;
    motion.done = true;
    if (!this.#motions[0]?.done) {
      if (this.#options.useCSS) this.#settleMotion(motion);
      return;
    }
    if (this.#deliveringChanges) return;
    this.#deliveringChanges = true;
    try {
      while (this.#motions[0]?.done) {
        const completed = this.#motions.shift()!;
        fireEvent(this.#root, "afterChange", [this, completed.index]);
        this.#settleMotion(completed);
      }
    } finally {
      this.#deliveringChanges = false;
    }
  }

  #settleMotion(motion: SlideMotion): void {
    if (this.#destroyRequested || this.#motion !== motion || motion.settled) return;
    // Positioning resets inline animation styles. Let queued writes finish first.
    if (this.#elementAnimationQueues.size) return;
    if (!this.#options.useCSS && this.#motions.length) return;
    motion.settled = true;
    this.#clearMotionTransitions();
    this.#animating = false;
    if (this.#slideCount > this.#options.slidesToShow || this.#options.fade) this.#position();
    if (this.#destroyRequested || this.#motion !== motion) return;
    this.#swipeLeft = null;
    if (this.#options.autoplay) this.#autoPlay();
    if (this.#options.accessibility === true) {
      this.#initADA();
      if (this.#options.focusOnChange) {
        const currentSlide = this.#slideAt(this.#currentSlide);
        if (currentSlide) {
          currentSlide.setAttribute("tabindex", "0");
          currentSlide.focus();
        }
      }
    }
  }

  prev(): void {
    if (this.#deferMutation(() => this.prev())) return;
    this.#goToRelative("previous");
  }
  slickPrev(): void {
    this.prev();
  }

  refresh(): void {
    if (this.#deferMutation(() => this.refresh())) return;
    this.#runSetup(() => {
      this.#updateBreakpoint(true);
      if (!this.#destroyRequested) this.#rebuild();
    });
  }

  #rebuild(initializing?: boolean): void {
    this.#teardown(true);
    this.#rootNodes = Array.from(this.#root.childNodes);
    this.#dragging = false;
    this.#direction = 1;
    this.#listWidth = null;
    this.#listHeight = null;
    this.#scrolling = false;
    this.#slideCount = 0;
    this.#slideWidth = 0;
    this.#slideTrack = null;
    this.#slides = [];
    this.#slideOffset = 0;
    this.#swipeLeft = null;
    this.#swiping = false;
    this.#list = null;
    this.#touchObject = {};
    this.#transformsEnabled = false;
    if (this.#destroyRequested) return;
    this.#init();

    if (!initializing && !this.#destroyRequested) {
      this.#goToIndex(this.#currentSlide, false);
    }
  }

  #registerBreakpoints(): void {
    this.#breakpointSettings.clear();
    const responsive = this.#baseOptions.responsive;
    if (Array.isArray(responsive)) {
      for (const block of responsive) {
        if (typeof block?.breakpoint === "number") this.#breakpointSettings.set(block.breakpoint, block.settings);
      }
    }
    this.#breakpoints = Array.from(this.#breakpointSettings.keys())
      .sort((a, b) => this.#baseOptions.mobileFirst ? a - b : b - a);
  }

  #reinit(): void {
    if (this.#destroyRequested) return;
    addClassName(this.#slides, "slick-slide");
    this.#slideCount = this.#slides.length;
    if (this.#currentSlide >= this.#slideCount && this.#currentSlide !== 0) {
      this.#currentSlide = Math.max(0, Math.min(
        this.#currentSlide - this.#options.slidesToScroll,
        this.#slideCount - 1,
      ));
    }
    if (this.#slideCount <= this.#options.slidesToShow) this.#currentSlide = 0;

    this.#setProps();
    this.#setupInfinite();
    if (this.#destroyRequested) return;
    this.#buildArrows();
    this.#buildDots();
    if (this.#destroyRequested) return;
    this.#updateArrows();
    this.#updateDots();
    this.#initializeControlEvents();
    this.#initializeBuildEvents();
    this.#setSlideClasses(this.#currentSlide);
    this.#position();
    if (this.#destroyRequested) return;
    this.#initializeFocusEvents();
    this.#paused = !this.#options.autoplay;
    this.#autoPlay();
    fireEvent(this.#root, "reInit", [this]);
  }

  #resize(): void {
    const windowWidth = window.innerWidth;

    if (windowWidth !== this.#windowWidth) {
      clearTimeout(this.#windowDelay);
      this.#windowDelay = window.setTimeout(() => {
        this.#windowWidth = window.innerWidth;
        this.#checkResponsive();
        if (!this.#unslicked) this.#position();
      }, 50);
    }
  }

  removeSlide(index: number | boolean, removeBefore?: boolean, removeAll?: boolean): boolean | void {
    return this.slickRemove(index, removeBefore, removeAll);
  }
  slickRemove(index: number | boolean, removeBefore?: boolean, removeAll?: boolean): boolean | void {
    if (this.#unslicked) return false;
    if (this.#deferMutation(() => this.slickRemove(index, removeBefore, removeAll))) return;
    if (typeof index === "boolean") {
      removeBefore = index;
      index = removeBefore === true ? 0 : this.#slideCount - 1;
    } else {
      index = removeBefore === true ? --index : index;
    }
    if (this.#slideCount < 1 || index < 0 || index > this.#slideCount - 1)
      return false;

    const removed = removeAll ? this.#allSlides.slice() : [this.#slides[index]];
    this.#runSetup(() => {
      this.#unload();
      const originals = new Set(removed.flatMap((slide) => this.#rowContents.get(slide) ?? [slide]));
      this.#rootNodes = this.#rootNodes.filter((node) => !originals.has(node as HTMLElement));
      this.#allSlides = this.#allSlides.filter((slide) => !removed.includes(slide));
      this.#slides = this.#slides.filter((slide) => !removed.includes(slide));
      for (const slide of removed) {
        this.#restoreSlide(slide);
        for (const original of this.#rowContents.get(slide) ?? []) {
          setElementAttribute(original, "style", this.#rowStyles.get(original) ?? null);
          this.#rowStyles.delete(original);
        }
        this.#rowContents.delete(slide);
        slide.remove();
      }
      this.#reinit();
    });
  }

  #setCSS(position: number): void {
    const slideTrack = this.#slideTrack;
    if (!slideTrack || !this.#positionProp) return;

    let x: string, y: string;
    if (this.#options.rtl === true) position = -position;
    this.#transformPosition = position;
    x = this.#positionProp === "left" ? Math.ceil(position) + "px" : "0";
    y = this.#positionProp === "top" ? Math.ceil(position) + "px" : "0";

    if (this.#transformsEnabled === false) {
      slideTrack.style[this.#positionProp] = position + "px";
    } else {
      slideTrack.style.transform = this.#options.useCSS
        ? "translate3d(" + x + ", " + y + ", 0)"
        : "translate(" + x + ", " + y + ")";
    }
  }

  #setDimensions(): void {
    const slidesToShow = this.#effectiveSlidesToShow();
    const list = this.#list;
    const slideTrack = this.#slideTrack;
    const firstSlide = this.#slides[0];
    const trackSlides = slideTrack
      ? directChildrenMatching(slideTrack, ".slick-slide")
      : [];

    if (!list || !slideTrack) return;

    // A one-slide center layout can apply adaptive height even when the
    // configured count is higher. Release that height before remeasuring.
    if (this.#shortCenterAdaptiveHeight && (
      slidesToShow !== 1 || !this.#options.adaptiveHeight ||
      this.#options.vertical || !firstSlide
    )) {
      list.style.height = "";
      this.#shortCenterAdaptiveHeight = false;
    }

    if (!firstSlide) return;

    const firstSlideOuterHeight = getOuterHeight(firstSlide, true);

    if (this.#options.vertical === false) {
      if (this.#options.centerMode === true) {
        list.style.padding = "0px " + this.#options.centerPadding;
      }
    } else {
      list.style.height =
        firstSlideOuterHeight * slidesToShow + "px";
      if (this.#options.centerMode === true) {
        list.style.padding = this.#options.centerPadding + " 0px";
      }
    }

    this.#listWidth = getContentWidth(list);
    this.#listHeight = getContentHeight(list);

    if (
      this.#options.vertical === false &&
      this.#options.variableWidth === false
    ) {
      this.#slideWidth = Math.ceil(this.#listWidth / slidesToShow);
      slideTrack.style.width =
        Math.ceil(this.#slideWidth * trackSlides.length) + "px";
    } else if (this.#options.variableWidth === true) {
      slideTrack.style.width = 5000 * this.#slideCount + "px";
    } else {
      this.#slideWidth = Math.ceil(this.#listWidth);
      slideTrack.style.height =
        Math.ceil(firstSlideOuterHeight * trackSlides.length) + "px";
    }

    const offset =
      getOuterWidth(firstSlide, true) - getContentWidth(firstSlide);
    if (this.#options.variableWidth === false) {
      for (const slide of trackSlides) {
        slide.style.width = this.#slideWidth - offset + "px";
      }
    }
  }

  #setFade(): void {
    let targetLeft: number;
    const slides = this.#slides;

    slides.forEach((element, index) => {
      targetLeft = this.#slideWidth * index * -1;
      if (this.#options.rtl === true) {
        element.style.position = "relative";
        element.style.right = targetLeft + "px";
        element.style.left = "";
        element.style.top = "0px";
        element.style.zIndex = String(this.#options.zIndex - 2);
        element.style.opacity = "0";
      } else {
        element.style.position = "relative";
        element.style.left = targetLeft + "px";
        element.style.right = "";
        element.style.top = "0px";
        element.style.zIndex = String(this.#options.zIndex - 2);
        element.style.opacity = "0";
      }
    });

    const currentSlide = slides[this.#currentSlide];
    if (currentSlide) {
      currentSlide.style.zIndex = String(this.#options.zIndex - 1);
      currentSlide.style.opacity = "1";
    }
  }

  #setHeight(): void {
    if (
      this.#effectiveSlidesToShow() === 1 &&
      this.#options.adaptiveHeight === true &&
      this.#options.vertical === false
    ) {
      const currentSlide = this.#slideAt(this.#currentSlide);
      const list = this.#list;
      if (!currentSlide || !list) return;

      const targetHeight = getOuterHeight(currentSlide, true);
      list.style.height = targetHeight + "px";
      this.#shortCenterAdaptiveHeight = this.#options.slidesToShow !== 1;
    }
  }

  setOption<K extends keyof SlickOptions>(option: K, value: SlickOptions[K], refresh?: boolean): void;
  setOption(options: Partial<SlickOptions>, refresh?: boolean): void;
  setOption(option: keyof SlickOptions | Partial<SlickOptions>, value?: SlickOptions[keyof SlickOptions], refresh = false): void {
    this.#updateOptions(option, value, refresh);
  }

  slickSetOption<K extends keyof SlickOptions>(option: K, value: SlickOptions[K], refresh?: boolean): void;
  slickSetOption(options: Partial<SlickOptions>, refresh?: boolean): void;
  slickSetOption(option: keyof SlickOptions | Partial<SlickOptions>, value?: SlickOptions[keyof SlickOptions], refresh = false): void {
    this.#updateOptions(option, value, refresh);
  }

  #updateOptions(option: keyof SlickOptions | Partial<SlickOptions>, value?: SlickOptions[keyof SlickOptions], refresh = false): void {
    if (this.#deferMutation(() => this.#updateOptions(option, value, refresh))) return;
    let breakpointChanged = false;
    this.#runSetup(() => {
      if (typeof option === "object" && option !== null) {
        this.#baseOptions = mergeOptions(this.#baseOptions, option);
        refresh = value === true;
      } else if (typeof option === "string") {
        this.#baseOptions = mergeOptions(this.#baseOptions, { [option]: value });
      }
      this.#registerBreakpoints();
      breakpointChanged = this.#updateBreakpoint();
      if (this.#destroyRequested) return;
      if (!breakpointChanged) this.#computeOptions();
      if (refresh) {
        this.#rebuild(true);
        if (this.#destroyRequested) return;
        if (breakpointChanged) fireEvent(this.#root, "breakpoint", [this, this.#activeBreakpoint]);
        fireEvent(this.#root, "reInit", [this]);
      } else if (!this.#options.autoplay) {
        this.#autoPlayClear();
      }
    });
    if (breakpointChanged && this.#unslicked) {
      fireEvent(this.#root, "breakpoint", [this, this.#activeBreakpoint]);
    }
  }

  setPosition(): void {
    if (this.#deferMutation(() => this.setPosition())) return;
    this.#position();
  }

  #position(): void {
    if (this.#unslicked || this.#destroyRequested) return;
    this.#setDimensions();
    this.#setHeight();
    if (this.#options.fade === false)
      this.#setCSS(this.#getLeft(this.#currentSlide));
    else this.#setFade();
    fireEvent(this.#root, "setPosition", [this]);
  }

  #setProps(): void {
    this.#syncDirection();
    const bodyStyle = document.body.style;
    const slider = this.#root;
    this.#positionProp = this.#options.vertical === true ? "top" : "left";
    if (slider) {
      if (this.#positionProp === "top") slider.classList.add("slick-vertical");
      else slider.classList.remove("slick-vertical");
    }

    if (bodyStyle.transform !== undefined) {
      this.#animType = "transform";
      this.#transformType = "transform";
      this.#transitionType = "transition";
    } else {
      this.#animType = false;
      this.#transformType = null;
      this.#transitionType = null;
    }
    this.#transformsEnabled =
      this.#options.useTransform && this.#animType === "transform";
  }

  #clearFocusIfSlideWillBeHidden(visibleSlides: Element[]): void {
    const slider = this.#root;
    const activeElement = document.activeElement as HTMLElement | null;
    if (!slider || !activeElement || !slider.contains(activeElement)) return;

    const focusedSlide = directTrackSlides(this.#slideTrack, ".slick-slide")
      .find((slide) => slide.contains(activeElement));
    if (!focusedSlide) return;
    const visibleSlideSet = new Set(visibleSlides);
    if (visibleSlideSet.has(focusedSlide)) return;

    activeElement.blur?.();
  }

  #setSlideClasses(index: number): void {
    let centerOffset: number, indexOffset: number, remainder: number;
    const allSlides = directTrackSlides(this.#slideTrack, ".slick-slide");
    const originalSlides = this.#slides;
    const currentSlide = originalSlides[index];

    removeClassName(allSlides, "slick-active slick-center slick-current");
    currentSlide?.classList.add("slick-current");

    if (this.#options.centerMode === true) {
      const evenCoef = this.#options.slidesToShow % 2 === 0 ? 1 : 0;
      centerOffset = Math.floor(this.#options.slidesToShow / 2);

      // When every slide fits, there are no clones. Preserve the requested
      // slidesToShow so adding slides or crossing breakpoints still works.
      if (this.#slideCount <= this.#options.slidesToShow) {
        addClassName(originalSlides, "slick-active");
      } else if (this.#options.infinite === true) {
        if (
          index >= centerOffset &&
          index <= this.#slideCount - 1 - centerOffset
        ) {
          addClassToSlice(
            originalSlides,
            index - centerOffset + evenCoef,
            index + centerOffset + 1,
            "slick-active",
          );
        } else {
          indexOffset = this.#options.slidesToShow + index;
          addClassToSlice(
            allSlides,
            indexOffset - centerOffset + 1 + evenCoef,
            indexOffset + centerOffset + 2,
            "slick-active",
          );
        }

        if (index === 0) {
          allSlides[
            this.#options.slidesToShow + this.#slideCount + 1
          ]?.classList.add("slick-center");
        } else if (index === this.#slideCount - 1) {
          allSlides[this.#options.slidesToShow]?.classList.add("slick-center");
        }
      } else {
        addClassToSlice(
          originalSlides,
          Math.max(0, index - centerOffset + evenCoef),
          Math.min(this.#slideCount, index + centerOffset + 1),
          "slick-active",
        );
      }
      currentSlide?.classList.add("slick-center");
    } else {
      if (index >= 0 && index <= this.#slideCount - this.#options.slidesToShow) {
        addClassToSlice(
          originalSlides,
          index,
          index + this.#options.slidesToShow,
          "slick-active",
        );
      } else if (allSlides.length <= this.#options.slidesToShow) {
        addClassName(allSlides, "slick-active");
      } else {
        remainder = this.#slideCount % this.#options.slidesToShow;
        indexOffset =
          this.#options.infinite === true
            ? this.#options.slidesToShow + index
            : index;

        if (
          this.#options.slidesToShow === this.#options.slidesToScroll &&
          this.#slideCount - index < this.#options.slidesToShow
        ) {
          addClassToSlice(
            allSlides,
            indexOffset - (this.#options.slidesToShow - remainder),
            indexOffset + remainder,
            "slick-active",
          );
        } else {
          addClassToSlice(
            allSlides,
            indexOffset,
            indexOffset + this.#options.slidesToShow,
            "slick-active",
          );
        }
      }
    }

    const visibleSlides = allSlides.filter((slide) =>
      slide.classList.contains("slick-active"),
    );
    this.#clearFocusIfSlideWillBeHidden(visibleSlides);
    const visibleSlideSet = new Set(visibleSlides);
    for (const slide of allSlides) {
      setElementAttribute(
        slide,
        "aria-hidden",
        visibleSlideSet.has(slide) ? "false" : "true",
      );
    }

    if (!this.#setupActions && this.#lazyBuild && this.#lazyBuild === this.#buildEvents && (
      this.#options.lazyLoad === "ondemand" ||
      this.#options.lazyLoad === "anticipated"
    )) {
      this.#lazyLoad();
    }
  }

  #setupInfinite(): void {
    let i: number, slideIndex: number | null, infiniteCount: number;
    const slideTrack = this.#slideTrack;

    if (this.#options.infinite === true && this.#options.fade === false) {
      slideIndex = null;
      if (slideTrack && this.#slideCount > this.#options.slidesToShow) {
        infiniteCount =
          this.#options.centerMode === true
            ? this.#options.slidesToShow + 1
            : this.#options.slidesToShow;
        for (i = this.#slideCount; i > this.#slideCount - infiniteCount; i -= 1) {
          slideIndex = i - 1;
          const sourceSlide = this.#slideAt(slideIndex);
          if (!sourceSlide) continue;

          const clone = this.#createClone(sourceSlide, slideIndex - this.#slideCount);
          slideTrack.prepend(clone);
          this.#initializeClone(clone, sourceSlide);
          if (this.#destroyRequested) return;
        }
        for (i = 0; i < infiniteCount + this.#slideCount; i += 1) {
          slideIndex = i;
          const sourceSlide = this.#slideAt(slideIndex);
          if (!sourceSlide) continue;

          const clone = this.#createClone(sourceSlide, slideIndex + this.#slideCount);
          slideTrack.append(clone);
          this.#initializeClone(clone, sourceSlide);
          if (this.#destroyRequested) return;
        }
      }
    }
  }

  #interrupt(toggle: boolean): void {
    if (!toggle) this.#autoPlay();
    this.#interrupted = toggle;
  }

  #selectHandler(event: Event): void {
    const targetSlide = closestSlickSlide(event.target);
    let index = parseInt(
      targetSlide?.getAttribute("data-slick-index") ?? "0",
      10,
    );
    if (Number.isNaN(index)) index = 0;
    if (this.#slideCount <= this.#options.slidesToShow) {
      this.#slideHandler(index, false, true);
      return;
    }
    this.#slideHandler(index);
  }

  #slideHandler(index: number, sync = false, dontAnimate = false): void {
    if (this.#unslicked || this.#destroyRequested || this.#slideCount === 0 || !Number.isFinite(index)) return;
    if (this.#animating && this.#options.waitForAnimate) return;
    const oldSlide = this.#currentSlide;
    if (this.#options.fade && oldSlide === index) return;

    const slidesToScroll = this.#options.slidesToScroll;
    const lastIndex = this.#options.infinite ? Infinity
      : this.#options.centerMode ? this.#slideCount - slidesToScroll
      : this.#getDotCount() * slidesToScroll;
    if (!this.#options.infinite && (index < 0 || index > lastIndex)) {
      if (!this.#options.fade) {
        const motion = this.#startMotion(oldSlide);
        const complete = () => this.#completeMotion(motion);
        if (!dontAnimate && this.#slideCount > this.#options.slidesToShow) {
          this.#animateSlide(this.#getLeft(oldSlide), complete);
        } else {
          complete();
        }
      }
      return;
    }

    let animSlide = index;
    const remainder = this.#slideCount % slidesToScroll;
    if (index < 0) {
      animSlide = remainder ? this.#slideCount - remainder : index + this.#slideCount;
    } else if (index >= this.#slideCount) {
      animSlide = remainder ? 0 : index - this.#slideCount;
    }
    if (animSlide < 0 || animSlide >= this.#slideCount) return;

    this.#autoPlayClear();
    const motion = this.#startMotion(animSlide);
    const complete = () => this.#completeMotion(motion);
    this.#animating = true;
    fireEvent(this.#root, "beforeChange", [this, oldSlide, animSlide]);
    if (this.#motion !== motion || this.#destroyRequested) {
      complete();
      return;
    }
    this.#currentSlide = animSlide;
    this.#setSlideClasses(animSlide);
    if (!sync && animSlide !== oldSlide) this.#asNavFor(animSlide);
    if (this.#motion !== motion || this.#destroyRequested) {
      complete();
      return;
    }
    this.#updateDots();
    this.#updateArrows();

    if (this.#options.fade) {
      if (dontAnimate) {
        complete();
      } else {
        this.#animateHeight();
        if (this.#options.useCSS) {
          // Fades started by earlier moves may still be visible on other slides.
          for (const [index, slide] of this.#slides.entries()) {
            if (index !== animSlide && (index === oldSlide || Number(slide.style.opacity) > 0)) {
              this.#fadeSlideOut(index);
            }
          }
        } else {
          this.#fadeSlideOut(oldSlide);
        }
        this.#fadeSlide(animSlide, complete);
      }
    } else if (!dontAnimate && this.#slideCount > this.#options.slidesToShow) {
      this.#animateSlide(this.#getLeft(index), complete);
    } else {
      complete();
    }
  }

  #startLoad(): void {
    const prevArrowElements = this.#prevArrow;
    const nextArrowElements = this.#nextArrow;
    const dotsElement = this.#dots;
    const slider = this.#root;

    if (
      this.#options.arrows === true &&
      this.#slideCount > this.#options.slidesToShow
    ) {
      for (const element of prevArrowElements.concat(nextArrowElements)) {
        (element as HTMLElement).style.display = "none";
      }
    }
    if (
      this.#options.dots === true &&
      this.#slideCount > this.#options.slidesToShow
    ) {
      if (dotsElement) {
        dotsElement.style.display = "none";
      }
    }
    slider?.classList.add("slick-loading");
  }

  #swipeDirection(): string {
    let xDist: number, yDist: number, r: number, swipeAngle: number;
    const { startX, startY, curX, curY } = this.#touchObject;
    if (startX === undefined || startY === undefined || curX === undefined || curY === undefined) return "vertical";
    xDist = startX - curX;
    yDist = startY - curY;
    r = Math.atan2(yDist, xDist);
    swipeAngle = Math.round((r * 180) / Math.PI);
    if (swipeAngle < 0) swipeAngle = 360 - Math.abs(swipeAngle);

    if (swipeAngle <= 45 && swipeAngle >= 0)
      return this.#options.rtl === false ? "left" : "right";
    if (swipeAngle <= 360 && swipeAngle >= 315)
      return this.#options.rtl === false ? "left" : "right";
    if (swipeAngle >= 135 && swipeAngle <= 225)
      return this.#options.rtl === false ? "right" : "left";
    if (this.#options.verticalSwiping === true) {
      if (swipeAngle >= 35 && swipeAngle <= 135) return "down";
      else return "up";
    }
    return "vertical";
  }

  #swipeEnd(event: PointerEventData): boolean | void {
    if (!this.#prepareSwipe(event)) return;
    let slideCount: number = 0,
      direction: string;
    this.#dragging = false;
    this.#swiping = false;
    if (this.#scrolling) {
      this.#scrolling = false;
      return false;
    }
    this.#interrupted = false;
    this.#shouldClick = (this.#touchObject.swipeLength ?? 0) <= 10;
    if (this.#touchObject.curX === undefined) return false;

    if (this.#touchObject.edgeHit === true) {
      fireEvent(this.#root, "edge", [this, this.#swipeDirection()]);
    }

    if (this.#touchObject.swipeLength !== undefined && this.#touchObject.minSwipe !== undefined && this.#touchObject.swipeLength >= this.#touchObject.minSwipe) {
      direction = this.#swipeDirection();
      switch (direction) {
        case "left":
        case "down":
          slideCount = this.#options.swipeToSlide
            ? this.#checkNavigable(this.#currentSlide + this.#getSlideCount())
            : this.#currentSlide + this.#getSlideCount();
          break;
        case "right":
        case "up":
          slideCount = this.#options.swipeToSlide
            ? this.#checkNavigable(this.#currentSlide - this.#getSlideCount())
            : this.#currentSlide - this.#getSlideCount();
          break;
      }
      if (direction != "vertical") {
        this.#slideHandler(slideCount);
        this.#touchObject = {};
        fireEvent(this.#root, "swipe", [this, direction]);
      }
    } else {
      if (this.#touchObject.startX !== this.#touchObject.curX) {
        this.#slideHandler(this.#currentSlide);
        this.#touchObject = {};
      }
    }
  }

  #prepareSwipe(event: PointerEventData): boolean {
    if (this.#options.swipe === false || (this.#options.draggable === false && event.type.includes("mouse"))) {
      return false;
    }

    this.#touchObject.fingerCount = event.touches?.length ?? 1;
    const dimension = this.#options.verticalSwiping === true ? this.#listHeight : this.#listWidth;
    this.#touchObject.minSwipe = (dimension ?? 0) / this.#options.touchThreshold;
    return true;
  }

  #swipeMove(event: PointerEventData): boolean | void {
    if (!this.#prepareSwipe(event)) return;
    let curLeft: number,
      swipeDirection: string,
      swipeLength: number,
      positionOffset: number,
      verticalSwipeLength: number;
    const listWidth = Number(this.#listWidth ?? 0);
    const listHeight = Number(this.#listHeight ?? 0);
    const touches = event.touches !== undefined ? event.touches : null;

    if (!this.#dragging || this.#scrolling || (touches && touches.length !== 1) ||
        this.#touchObject.startX === undefined || this.#touchObject.startY === undefined)
      return false;

    curLeft = this.#getLeft(this.#currentSlide);
    const pointer = getPointerCoordinates(event);
    this.#touchObject.curX = pointer.x;
    this.#touchObject.curY = pointer.y;
    this.#touchObject.swipeLength = Math.round(
      Math.sqrt(Math.pow(this.#touchObject.curX - this.#touchObject.startX, 2)),
    );
    verticalSwipeLength = Math.round(
      Math.sqrt(Math.pow(this.#touchObject.curY - this.#touchObject.startY, 2)),
    );

    if (
      !this.#options.verticalSwiping &&
      !this.#swiping &&
      verticalSwipeLength > 4
    ) {
      this.#scrolling = true;
      return false;
    }
    if (this.#options.verticalSwiping === true)
      this.#touchObject.swipeLength = verticalSwipeLength;
    swipeDirection = this.#swipeDirection();
    if (this.#touchObject.swipeLength > 4) {
      this.#swiping = true;
      if (event.cancelable !== false) event.preventDefault();
    }
    positionOffset =
      (this.#options.rtl === false ? 1 : -1) *
      (this.#touchObject.curX > this.#touchObject.startX ? 1 : -1);
    if (this.#options.verticalSwiping === true) {
      positionOffset = this.#touchObject.curY > this.#touchObject.startY ? 1 : -1;
    }
    swipeLength = this.#touchObject.swipeLength;
    this.#touchObject.edgeHit = false;
    if (this.#options.infinite === false) {
      if (
        (this.#currentSlide === 0 && swipeDirection === "right") ||
        (this.#currentSlide >= this.#getDotCount() && swipeDirection === "left")
      ) {
        swipeLength = this.#touchObject.swipeLength * this.#options.edgeFriction;
        this.#touchObject.edgeHit = true;
      }
    }
    if (this.#options.vertical === false) {
      this.#swipeLeft = curLeft + swipeLength * positionOffset;
    } else {
      this.#swipeLeft =
        curLeft +
        swipeLength *
          (listWidth === 0 ? 0 : listHeight / listWidth) *
          positionOffset;
    }
    if (this.#options.verticalSwiping === true) {
      this.#swipeLeft = curLeft + swipeLength * positionOffset;
    }
    if (this.#options.fade === true || this.#options.touchMove === false)
      return false;
    if (this.#animating === true) {
      this.#swipeLeft = null;
      return false;
    }
    if (this.#swipeLeft !== null) this.#setCSS(this.#swipeLeft);
  }

  #swipeStart(event: PointerEventData): boolean | void {
    if (!this.#prepareSwipe(event)) return;
    this.#interrupted = true;
    if (
      this.#touchObject.fingerCount !== 1 ||
      this.#slideCount <= this.#options.slidesToShow
    ) {
      this.#touchObject = {};
      return false;
    }
    const pointer = getPointerCoordinates(event);
    this.#touchObject.startX = this.#touchObject.curX = pointer.x;
    this.#touchObject.startY = this.#touchObject.curY = pointer.y;
    this.#dragging = true;
  }

  unfilterSlides(): void {
    this.slickUnfilter();
  }
  slickUnfilter(): void {
    if (this.#deferMutation(() => this.slickUnfilter()) || this.#filter === null) return;
    this.#runSetup(() => {
      this.#filter = null;
      this.#unload();
      this.#applyFilter();
      this.#reinit();
    });
  }

  #unload(resetSlides = true): void {
    this.#buildEvents?.abort();
    this.#buildEvents = null;
    this.#lazyBuild = null;
    this.#releaseControls();
    this.#autoPlayClear();
    this.#removeClones();
    if (!resetSlides) return;

    removeClassName(this.#slides, "slick-slide slick-active slick-visible slick-current");
    setAttributesOnElements(this.#slides, { "aria-hidden": "true" });
    for (const slide of this.#slides) slide.style.width = "";
  }

  unslick(fromBreakpoint?: number): void {
    if (this.#deferMutation(() => this.unslick(fromBreakpoint))) return;
    fireEvent(this.#root, "unslick", [this, fromBreakpoint]);
    this.destroy();
  }

  #updateArrows(): void {
    if (
      this.#options.arrows === true &&
      this.#slideCount > this.#options.slidesToShow &&
      !this.#options.infinite
    ) {
      const prevArrowElements = this.#prevArrow;
      const nextArrowElements = this.#nextArrow;

      setArrowDisabledState(prevArrowElements, false);
      setArrowDisabledState(nextArrowElements, false);

      if (this.#currentSlide === 0) {
        setArrowDisabledState(prevArrowElements, true);
        setArrowDisabledState(nextArrowElements, false);
      } else if (
        this.#currentSlide >= this.#slideCount - this.#options.slidesToShow &&
        this.#options.centerMode === false
      ) {
        setArrowDisabledState(nextArrowElements, true);
        setArrowDisabledState(prevArrowElements, false);
      } else if (
        this.#currentSlide >= this.#slideCount - 1 &&
        this.#options.centerMode === true
      ) {
        setArrowDisabledState(nextArrowElements, true);
        setArrowDisabledState(prevArrowElements, false);
      }
    }
  }

  #updateDots(): void {
    const dotsRoot = this.#dots;
    if (dotsRoot instanceof Element) {
      const dotItems = Array.from(dotsRoot.querySelectorAll("li"));
      removeClassName(dotItems, "slick-active");

      const activeDotIndex = Math.floor(
        this.#currentSlide / this.#options.slidesToScroll,
      );
      dotItems[activeDotIndex]?.classList.add("slick-active");
    }
  }

  #visibility(): void {
    if (this.#options.autoplay) {
      this.#interrupted = !!document.hidden;
    }
  }

  /* ============================================================== */
  /* Public event API (matches jQuery's .on/.off so users can bind  */
  /* events to a Slick instance directly: slick.on('afterChange',…) */
  /* ============================================================== */

  on<K extends keyof SlickEventMap>(event: K, handler: (event: CustomEvent<SlickEventMap[K]>, ...args: SlickEventMap[K]) => unknown): this;
  on(event: string, handler: (...args: never[]) => unknown): this;
  on(event: string, handler: (...args: never[]) => unknown): this {
    on(this.#root, event, handler);
    return this;
  }
  off(event?: string, handler?: (...args: never[]) => unknown): this {
    off(this.#root, event, handler);
    return this;
  }
}

export default Slick;
