/**
 * modern-slick — TypeScript / native-DOM port of the original slick-carousel.
 *
 * The implementation follows Slick's established logic while targeting native
 * browser APIs. See README.md for the supported API and migration differences.
 */

import { Dom, collectElements, type DomInput, type DomFilter, type DomEventHandler } from "./dom";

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

type EventBridge = ($el: Dom, name: string, extras: unknown[]) => void;

type SlickAttributeValue = string | number | null;
export type SlickDomContent = Dom | Node | ArrayLike<Node> | string | null | undefined;
export type SlickFilter = DomFilter;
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
type SlideCommand = { message: "next" | "previous" | "index"; index?: number };
type ChangeEvent = { data: SlideCommand; currentTarget?: EventTarget | null; preventDefault?: () => void };
type PointerEventData = Event & Partial<Pick<MouseEvent, "clientX" | "clientY"> & Pick<TouchEvent, "touches">>;
type SwipeCommand = { action: "start" | "move" | "end" };
type SwipeEvent = PointerEventData & { data: SwipeCommand };
type TouchState = Partial<{ startX: number; startY: number; curX: number; curY: number; swipeLength: number; minSwipe: number; fingerCount: number; edgeHit: boolean }>;
type SlickElement = Element & { slick?: Slick };

const ADA_FOCUSABLE_SELECTOR = "a, input, button, select";
const HTML_EXPR = /^(?:\s*(<[\w\W]+>)[^>]*)$/;
const instances = new WeakMap<Element, Slick>();
const SLIDE_ATTRIBUTES = [
  "class", "style", "aria-hidden", "data-slick-index", "role", "id",
  "aria-describedby", "tabindex",
] as const;

let eventBridge: EventBridge | null = null;

export function setEventBridge(bridge: EventBridge | null): void {
  eventBridge = bridge;
}

export function emitSlickEvent<K extends keyof SlickEventMap>($el: Dom, name: K, extras: SlickEventMap[K]): void {
  fireEvent($el, name, extras);
}

function fireEvent<K extends keyof SlickEventMap>($el: Dom, name: K, extras: SlickEventMap[K]): void {
  $el.trigger(name, extras);
  eventBridge?.($el, name, extras);
}

function domElements($elements: Dom | null | undefined): HTMLElement[] {
  return ($elements?.get() as HTMLElement[] | undefined) || [];
}

function setElementAttribute(
  element: Element,
  name: string,
  value: SlickAttributeValue,
): void {
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, String(value));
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

function appendSlickContent(parent: Element, content: SlickDomContent): void {
  if (content == null) return;

  if (content instanceof Dom) {
    for (const element of content.get() as Node[]) {
      parent.appendChild(element);
    }
    return;
  }

  if (content instanceof Node) {
    parent.appendChild(content);
    return;
  }

  // Legacy customPaging callbacks can return a jQuery collection.
  if (typeof content === "object" && "length" in content) {
    for (const node of Array.from(content)) {
      if (node instanceof Node) parent.appendChild(node);
    }
    return;
  }

  if (typeof content === "string") {
    if (HTML_EXPR.test(content.trim())) {
      const template = document.createElement("template");
      template.innerHTML = content.trim();
      parent.append(...Array.from(template.content.childNodes));
      return;
    }

    parent.textContent = content;
  }
}

function resolveSlickInsertNodes(content: SlickDomContent): Node[] {
  if (content == null) return [];
  if (content instanceof Node) return [content];
  if (content instanceof Dom) return content.get() as Node[];

  return typeof content === "string" ? collectElements(content).get() : Array.from(content);
}

function insertSlickNodes(
  parent: Node,
  content: SlickDomContent,
  before: Node | null = null,
): void {
  const nodes = resolveSlickInsertNodes(content);
  if (!nodes.length) return;

  const fragment = document.createDocumentFragment();
  for (const node of nodes) {
    fragment.appendChild(node);
  }

  parent.insertBefore(fragment, before);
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

function isWindowLike(value: Element | Document | Window): value is Window {
  return "window" in value && value.window === value;
}

function isDocumentLike(value: Element | Document | Window): value is Document {
  return "nodeType" in value && value.nodeType === 9;
}

function getContentWidth(
  element: Element | Window | Document | null | undefined,
): number {
  if (!element) return 0;

  if (isWindowLike(element)) return element.innerWidth;

  if (isDocumentLike(element)) {
    const de = element.documentElement;
    return Math.max(
      element.body.scrollWidth,
      de.scrollWidth,
      element.body.offsetWidth,
      de.offsetWidth,
      de.clientWidth,
    );
  }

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

function getContentHeight(
  element: Element | Window | Document | null | undefined,
): number {
  if (!element) return 0;

  if (isWindowLike(element)) return element.innerHeight;

  if (isDocumentLike(element)) {
    const de = element.documentElement;
    return Math.max(
      element.body.scrollHeight,
      de.scrollHeight,
      element.body.offsetHeight,
      de.offsetHeight,
      de.clientHeight,
    );
  }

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

function directTrackSlides(
  $slideTrack: Dom | null | undefined,
  selector?: string,
): HTMLElement[] {
  const slideTrack = $slideTrack?.get(0) as Element | undefined;
  return slideTrack ? directChildrenMatching(slideTrack, selector) : [];
}

function directDotItems($dots: Dom | null | undefined): HTMLElement[] {
  const dots = $dots?.get(0) as Element | undefined;
  return dots ? directChildrenMatching(dots, "li") : [];
}

function trackDragstartTargets(
  $slideTrack: Dom | null | undefined,
): HTMLElement[] {
  const slideTrack = $slideTrack?.get(0) as Element | undefined;
  if (!slideTrack) return [];

  return Array.from(
    slideTrack.querySelectorAll<HTMLElement>(':not([draggable="true"])'),
  );
}

function addEventListenerToTargets(
  targets: Iterable<EventTarget>,
  type: string,
  listener: EventListener,
): void {
  for (const target of targets) {
    target.addEventListener(type, listener);
  }
}

function removeEventListenerFromTargets(
  targets: Iterable<EventTarget>,
  type: string,
  listener: EventListener,
): void {
  for (const target of targets) {
    target.removeEventListener(type, listener);
  }
}

function withEventData<T extends Event, D>(event: T, data: D): T & { data: D } {
  return Object.assign(event, { data });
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
  parent: Element,
  selector?: string,
): HTMLElement[] {
  return Array.from(parent.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && (!selector || child.matches(selector)),
  );
}

function reorderTrackSlides(
  $slideTrack: Dom | null | undefined,
  selector?: string,
): HTMLElement[] {
  const slideTrack = $slideTrack?.get(0) as Element | undefined;
  if (!slideTrack) return [];

  const slides = directChildrenMatching(slideTrack, selector);
  for (const slide of slides) {
    slideTrack.appendChild(slide);
  }

  return slides;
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
  activeBreakpoint: number | null = null;
  animType: "transform" | false | null = null;
  animProp: string | null = null;
  breakpoints: number[] = [];
  breakpointSettings: Record<number, SlickResponsiveBlock["settings"]> = {};
  focussed = false;
  interrupted = false;
  paused = true;
  positionProp: "left" | "top" | null = null;
  rowCount = 1;
  shouldClick = true;
  $slider: Dom;
  $slidesCache: Dom | null = null;
  transformType: "transform" | null = null;
  transitionType: "transition" | null = null;
  windowWidth = 0;
  respondTo: SlickOptions["respondTo"] = "window";
  windowTimer: ReturnType<typeof setTimeout> | null = null;
  windowDelay = 0;
  private pendingTimeouts = new Set<ReturnType<typeof setTimeout>>();
  private pendingFrames = new Set<number>();
  private elementAnimationQueues = new Map<HTMLElement, Array<() => void>>();
  private cloneSources = new WeakMap<HTMLElement, HTMLElement>();
  private cloneCleanups = new WeakMap<HTMLElement, () => void>();
  private originalRootClass: string | null = null;
  private slideAttributes = new WeakMap<HTMLElement, (string | null)[]>();
  private descendantTabIndexes = new WeakMap<Element, string | null>();
  private shortCenterAdaptiveHeight = false;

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
  get element(): Element { return this.$slider.get(0)!; }

  /** Snapshot of the current original slides, excluding loop clones. */
  get slides(): readonly HTMLElement[] { return domElements(this.$slides); }

  /** Resolve a rendered slide, including a loop clone, to its source slide. */
  getOriginalSlide(slide: HTMLElement): HTMLElement {
    return this.cloneSources.get(slide) ?? slide;
  }

  private createClone(original: HTMLElement, index: number): HTMLElement {
    const clone = original.cloneNode(true) as HTMLElement;
    stripIdsFromSubtree(clone);
    clone.setAttribute("data-slick-index", String(index));
    clone.classList.add("slick-cloned");
    this.cloneSources.set(clone, original);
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

  private initializeClone(clone: HTMLElement, original: HTMLElement): void {
    const cleanup = this.options.onClone?.(clone, original, this);
    if (typeof cleanup === "function") this.cloneCleanups.set(clone, cleanup);
  }

  private removeClones(): void {
    for (const clone of directTrackSlides(this.$slideTrack, ".slick-cloned")) {
      const cleanup = this.cloneCleanups.get(clone);
      this.cloneCleanups.delete(clone);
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

  private animateValue(
    from: number,
    to: number,
    update: (value: number) => void,
    done?: () => void,
    duration = this.options.speed,
    easing = this.options.easing,
  ): void {
    if (duration <= 0) {
      update(to);
      done?.();
      return;
    }

    const start = performance.now();
    let frame: number;
    const tick = (now: number) => {
      this.pendingFrames.delete(frame);
      if (this.unslicked) return;
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const eased =
        easing === "swing" ? 0.5 - Math.cos(progress * Math.PI) / 2 : progress;
      update(from + (to - from) * eased);
      if (progress === 1) {
        done?.();
      } else {
        frame = window.requestAnimationFrame(tick);
        this.pendingFrames.add(frame);
      }
    };

    frame = window.requestAnimationFrame(tick);
    this.pendingFrames.add(frame);
  }

  // Slick 1.8.1 uses jQuery's default per-element animation queue for
  // left/top, height and opacity. Its transform fallback instead animates
  // independent plain objects; retain that distinction.
  private animateElement(
    element: HTMLElement,
    property: "left" | "top" | "height" | "opacity",
    to: number,
    done?: () => void,
  ): void {
    const duration = this.options.speed;
    const easing = this.options.easing;
    const existing = this.elementAnimationQueues.get(element);
    const queue = existing ?? [];

    const run = () => {
      const computed = parseFloat(getComputedStyle(element)[property]);
      const from = Number.isFinite(computed) ? computed : property === "opacity" ? 1 : 0;
      this.animateValue(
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
            if (this.elementAnimationQueues.get(element) === queue) {
              queue.shift();
              if (queue.length) queue[0]();
              else this.elementAnimationQueues.delete(element);
            }
          }
        },
        duration,
        easing,
      );
    };

    queue.push(run);
    if (!existing) {
      this.elementAnimationQueues.set(element, queue);
      run();
    }
  }
  private previousDirection: string | null = null;
  private ownsDirection = false;
  private builtRows = false;
  private rowStyles = new Map<HTMLElement, string | null>();

  private schedule(callback: () => void, delay: number): void {
    const timer = setTimeout(() => {
      this.pendingTimeouts.delete(timer);
      if (!this.unslicked) callback();
    }, delay);
    this.pendingTimeouts.add(timer);
  }

  private restoreDirection(): void {
    if (!this.ownsDirection) return;
    const slider = this.$slider.get(0) as Element;
    // Do not overwrite a direction changed by the consumer in the meantime.
    if (slider.getAttribute("dir") === "rtl") {
      setElementAttribute(slider, "dir", this.previousDirection);
    }
    this.ownsDirection = false;
  }

  private syncDirection(): void {
    if (!this.options.rtl) {
      this.restoreDirection();
      return;
    }
    const slider = this.$slider.get(0) as Element;
    if (!this.ownsDirection) {
      this.previousDirection = slider.getAttribute("dir");
      this.ownsDirection = true;
    }
    slider.setAttribute("dir", "rtl");
  }

  $list!: Dom;
  $slideTrack!: Dom;
  $slides!: Dom;
  $dots: Dom | null = null;
  $prevArrow!: Dom;
  $nextArrow!: Dom;

  options!: SlickOptions;
  defaults: SlickOptions;
  initials: Partial<Slick>;
  originalSettings: SlickOptions;

  ajaxLoader: HTMLElement | null = null;
  animating = false;
  autoPlayTimer: ReturnType<typeof setInterval> | null = null;
  currentDirection = 0;
  currentLeft: number | null = null;
  currentSlide = 0;
  direction = 1;
  $dotsExtra: Dom | null = null;
  listWidth: number | null = null;
  listHeight: number | null = null;
  loadIndex = 0;
  lazyLoadWarningShown = false;
  scrolling = false;
  slideCount = 0;
  slideWidth = 0;
  sliding = false;
  swipeLeft: number | null = null;
  swiping = false;
  unslicked = false;
  dragging = false;
  transformsEnabled = false;
  touchObject: TouchState = {};

  htmlExpr = /^(?:\s*(<[\w\W]+>)[^>]*)$/;
  instanceUid: number;
  static instanceCounter = 0;

  // Bound handlers, stored so .off() can match by reference.
  _changeSlide!: (e: ChangeEvent) => void;
  _clickHandler!: (e: Event) => void;
  _selectHandler!: (e: Event) => void;
  _setPosition!: () => void;
  _swipeHandler!: (e: SwipeEvent) => void;
  _keyHandler!: (e: KeyboardEvent) => void;
  _instanceVisibility!: () => void;
  _instanceOrient!: () => void;
  _instanceResize!: () => void;
  _interruptTrue!: () => void;
  _interruptFalse!: () => void;
  _focusin!: (e: Event) => void;
  _focusout!: (e: Event) => void;
  _preventDefault!: (e: Event) => void;
  _changeSlidePrevious!: EventListener;
  _changeSlideNext!: EventListener;
  _changeSlideIndex!: EventListener;
  _swipeStartEvent!: EventListener;
  _swipeMoveEvent!: EventListener;
  _swipeEndEvent!: EventListener;

  constructor(element: Element | string, settings?: Partial<SlickOptions>) {
    this.defaults = Slick.defaults;
    this.initials = {
      animating: false,
      dragging: false,
      autoPlayTimer: null,
      currentDirection: 0,
      currentLeft: null,
      currentSlide: 0,
      direction: 1,
      $dots: null,
      listWidth: null,
      listHeight: null,
      loadIndex: 0,
      $nextArrow: new Dom(),
      $prevArrow: new Dom(),
      scrolling: false,
      slideCount: 0,
      slideWidth: 0,
      $slideTrack: new Dom(),
      $slides: new Dom(),
      sliding: false,
      slideOffset: 0,
      swipeLeft: null,
      swiping: false,
      $list: new Dom(),
      touchObject: {},
      transformsEnabled: false,
      unslicked: false,
    };
    Object.assign(this, this.initials);

    const el =
      typeof element === "string"
        ? document.querySelector(element)
        : element;
    if (!el) {
      throw new Error("Slick: target element not found");
    }
    this.$slider = collectElements(el);

    if (this.$slider.hasClass("slick-initialized")) {
      throw new Error("Slick: target is already initialized");
    }

    // Match jQuery slick's precedence: $.extend({}, defaults, settings, dataSettings)
    // — the `data-slick` attribute overrides the JS `settings` object, so
    // per-element `data-slick` overrides of a shared JS config keep working.
    this.options = Object.assign(
      {},
      Slick.defaults,
      settings || {},
      this._readDataAttr(el),
    ) as SlickOptions;
    this.currentSlide = this.options.initialSlide;
    this.originalSettings = this.options;

    // Bind handlers so .off() can reference the same functions and `this`
    // is correctly preserved (jQuery used $.proxy throughout).
    this._changeSlide = this.changeSlide.bind(this);
    this._clickHandler = this.clickHandler.bind(this);
    this._selectHandler = this.selectHandler.bind(this);
    this._setPosition = this.setPosition.bind(this);
    this._swipeHandler = this.swipeHandler.bind(this);
    this._keyHandler = this.keyHandler.bind(this);
    this._instanceVisibility = this.visibility.bind(this);
    this._instanceOrient = this.orientationChange.bind(this);
    this._instanceResize = this.resize.bind(this);
    this._interruptTrue = () => this.interrupt(true);
    this._interruptFalse = () => this.interrupt(false);
    this._focusin = this.focusHandlerIn.bind(this);
    this._focusout = this.focusHandlerOut.bind(this);
    this._preventDefault = (e: Event) => e.preventDefault();
    this._changeSlidePrevious = (event: Event) => {
      this._changeSlide(withEventData(event, { message: "previous" } as const));
    };
    this._changeSlideNext = (event: Event) => {
      this._changeSlide(withEventData(event, { message: "next" } as const));
    };
    this._changeSlideIndex = (event: Event) => {
      this._changeSlide(withEventData(event, { message: "index" } as const));
    };
    this._swipeStartEvent = (event: Event) => {
      this._swipeHandler(withEventData(event, { action: "start" } as const));
    };
    this._swipeMoveEvent = (event: Event) => {
      this._swipeHandler(withEventData(event, { action: "move" } as const));
    };
    this._swipeEndEvent = (event: Event) => {
      this._swipeHandler(withEventData(event, { action: "end" } as const));
    };

    this.instanceUid = ++Slick.instanceCounter;
    // Keep the legacy instance property for the jQuery bridge.
    (el as SlickElement).slick = this;
    instances.set(el, this);

    this.registerBreakpoints();
    this.init(true);
  }

  _readDataAttr(el: Element): Partial<SlickOptions> {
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

  private rememberSlideAttributes(slides: HTMLElement[]): void {
    for (const slide of slides) {
      if (!this.slideAttributes.has(slide)) {
        this.slideAttributes.set(slide, SLIDE_ATTRIBUTES.map(name => slide.getAttribute(name)));
      }
    }
  }

  private setDescendantTabIndex(slides: HTMLElement[], value: string): void {
    for (const slide of slides) {
      for (const descendant of slide.querySelectorAll(ADA_FOCUSABLE_SELECTOR)) {
        if (descendant.closest(".slick-slider") !== this.element) continue;
        if (!slide.classList.contains("slick-cloned") && !this.descendantTabIndexes.has(descendant)) {
          this.descendantTabIndexes.set(descendant, descendant.getAttribute("tabindex"));
        }
        descendant.setAttribute("tabindex", value);
      }
    }
  }

  activateADA(): void {
    const slideTrack = this.$slideTrack.get(0) as Element | undefined;
    if (!slideTrack) return;

    const activeSlides = directTrackSlides(this.$slideTrack, ".slick-active");

    setAttributesOnElements(activeSlides, {
      "aria-hidden": "false",
      tabindex: "0",
    });
    this.setDescendantTabIndex(activeSlides, "0");
  }

  addSlide(markup: SlickDomContent, index?: number | boolean, addBefore?: boolean): boolean | void {
    return this.slickAdd(markup, index, addBefore);
  }
  slickAdd(markup: SlickDomContent, index?: number | boolean, addBefore?: boolean): boolean | void {
    if (typeof index === "boolean") {
      addBefore = index;
      index = undefined;
    } else if (typeof index === "number" && (index < 0 || index >= this.slideCount)) {
      return false;
    }

    this.unload();

    const slideTrack = this.$slideTrack.get(0) as Node | undefined;
    if (!slideTrack) return false;

    if (typeof index === "number") {
      if (index === 0 && this.$slides.length === 0) {
        insertSlickNodes(slideTrack, markup);
      } else {
        const targetSlide = this.$slides.get(index) as Node | undefined;
        const parent = targetSlide?.parentNode;
        if (!targetSlide || !parent) return false;

        insertSlickNodes(
          parent,
          markup,
          addBefore ? targetSlide : targetSlide.nextSibling,
        );
      }
    } else {
      insertSlickNodes(
        slideTrack,
        markup,
        addBefore === true ? slideTrack.firstChild : null,
      );
    }

    const trackSlides = reorderTrackSlides(
      this.$slideTrack,
      this.options.slide,
    );
    this.rememberSlideAttributes(trackSlides);
    trackSlides.forEach((slide, currentIndex) => {
      slide.setAttribute("data-slick-index", String(currentIndex));
    });

    this.$slides = collectElements(trackSlides);
    this.$slidesCache = this.$slides;
    this.reinit();
  }

  animateHeight(): void {
    if (
      this.effectiveSlidesToShow() === 1 &&
      this.options.adaptiveHeight === true &&
      this.options.vertical === false
    ) {
      const list = this.$list.get(0) as HTMLElement | undefined;
      const currentSlide = this.$slides.get(this.currentSlide) as
        | HTMLElement
        | undefined;
      if (!list || !currentSlide) return;

      const targetHeight = getOuterHeight(currentSlide, true);
      if (this.options.useCSS === false) {
        this.animateElement(list, "height", targetHeight);
        return;
      }
      if (this.options.speed <= 0) {
        list.style.height = targetHeight + "px";
        return;
      }

      list.style.transition =
        "height " + this.options.speed + "ms " + this.options.cssEase;
      list.style.height = targetHeight + "px";
      this.schedule(() => {
        list.style.transition = "";
      }, this.options.speed);
    }
  }

  animateSlide(targetLeft: number, callback?: () => void): void {
    const slideTrack = this.$slideTrack.get(0) as HTMLElement | undefined;
    this.animateHeight();

    if (!slideTrack || !this.positionProp) {
      callback?.();
      return;
    }

    if (this.options.rtl === true && this.options.vertical === false)
      targetLeft = -targetLeft;

    if (!this.transformsEnabled) {
      this.animateElement(slideTrack, this.positionProp, targetLeft, callback);
      return;
    }

    if (this.options.useCSS === false) {
      const from =
        (this.currentLeft ?? 0) * (this.options.rtl && !this.options.vertical ? -1 : 1);
      this.animateValue(
        from,
        targetLeft,
        (value) => {
          slideTrack.style.transform = this.options.vertical
            ? `translate(0, ${value}px)`
            : `translate(${value}px, 0)`;
        },
        callback,
      );
      return;
    }

    targetLeft = Math.ceil(targetLeft);
    const transformValue =
      this.options.vertical === false
        ? "translate3d(" + targetLeft + "px, 0, 0)"
        : "translate3d(0, " + targetLeft + "px, 0)";

    if (this.options.speed <= 0) {
      slideTrack.style.transform = transformValue;
      callback?.();
      return;
    }

    this.applyTransition();
    slideTrack.style.transform = transformValue;
    this.schedule(() => {
      this.disableTransition();
      callback?.();
    }, this.options.speed);
  }

  getNavTarget(): Dom | null {
    return this.options.asNavFor ? collectElements(this.options.asNavFor).not(this.$slider) : null;
  }

  asNavFor(index: number): void {
    for (const element of this.getNavTarget()?.get() ?? []) {
      const target = (element as SlickElement).slick;
      if (target && !target.unslicked) target.slideHandler(index, true);
    }
  }

  applyTransition(slide?: number): void {
    const slideTrack = this.$slideTrack.get(0) as HTMLElement | undefined;
    const slideElement = this.$slides.get(slide ?? 0) as
      | HTMLElement
      | undefined;
    if (!this.transitionType) return;

    let transition: string;
    if (this.options.fade === false) {
      transition =
        this.transformType +
        " " +
        this.options.speed +
        "ms " +
        this.options.cssEase;
    } else {
      transition =
        "opacity " + this.options.speed + "ms " + this.options.cssEase;
    }
    if (this.options.fade === false) {
      if (slideTrack) {
        slideTrack.style.transition = transition;
      }
    } else if (slideElement) {
      slideElement.style.transition = transition;
    }
  }

  autoPlay(): void {
    this.autoPlayClear();
    if (!this.unslicked && this.slideCount > this.options.slidesToShow) {
      this.autoPlayTimer = setInterval(
        () => this.autoPlayIterator(),
        this.options.autoplaySpeed,
      );
    }
  }

  autoPlayClear(): void {
    if (this.autoPlayTimer) clearInterval(this.autoPlayTimer);
    this.autoPlayTimer = null;
  }

  autoPlayIterator(): void {
    let slideTo = this.currentSlide + this.options.slidesToScroll;
    if (!this.paused && !this.interrupted && !this.focussed) {
      if (this.options.infinite === false) {
        if (
          this.direction === 1 &&
          this.currentSlide + 1 === this.slideCount - 1
        ) {
          this.direction = 0;
        } else if (this.direction === 0) {
          slideTo = this.currentSlide - this.options.slidesToScroll;
          if (this.currentSlide - 1 === 0) this.direction = 1;
        }
      }
      this.slideHandler(slideTo);
    }
  }

  buildArrows(): void {
    if (this.options.arrows === true) {
      const prevArrow = collectElements(this.options.prevArrow);
      const nextArrow = collectElements(this.options.nextArrow);
      const prevArrowElements = domElements(prevArrow);
      const nextArrowElements = domElements(nextArrow);

      this.$prevArrow = prevArrow;
      this.$nextArrow = nextArrow;
      addClassName(prevArrowElements, "slick-arrow");
      addClassName(nextArrowElements, "slick-arrow");

      if (this.slideCount > this.options.slidesToShow) {
        removeClassName(prevArrowElements, "slick-hidden");
        removeAttributesFromElements(prevArrowElements, "aria-hidden tabindex");
        removeClassName(nextArrowElements, "slick-hidden");
        removeAttributesFromElements(nextArrowElements, "aria-hidden tabindex");

        const appendArrowsTarget =
          (this.options.appendArrows
            ? (collectElements(this.options.appendArrows).get(0) as
                | Element
                | undefined)
            : undefined) || (this.$slider.get(0) as Element | undefined);

        if (
          appendArrowsTarget &&
          this.htmlExpr.test(this.options.prevArrow as string)
        ) {
          for (const element of [...prevArrowElements].reverse()) {
            appendArrowsTarget.prepend(element);
          }
        }
        if (
          appendArrowsTarget &&
          this.htmlExpr.test(this.options.nextArrow as string)
        ) {
          for (const element of nextArrowElements) {
            appendArrowsTarget.append(element);
          }
        }
        if (this.options.infinite !== true) {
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

  buildDots(): void {
    if (
      this.options.dots === true &&
      this.slideCount > this.options.slidesToShow
    ) {
      const slider = this.$slider.get(0) as Element;
      slider.classList.add("slick-dotted");

      const dot = document.createElement("ul");
      dot.className = this.options.dotsClass;
      for (let i = 0; i <= this.getDotCount(); i += 1) {
        const dotItem = document.createElement("li");
        appendSlickContent(
          dotItem,
          this.options.customPaging.call(this, this, i),
        );
        dot.appendChild(dotItem);
      }

      const appendDotsTarget =
        (this.options.appendDots
          ? (collectElements(this.options.appendDots).get(0) as Element | undefined)
          : undefined) || slider;
      appendDotsTarget.appendChild(dot);

      this.$dots = collectElements(dot);
      dot.querySelector("li")?.classList.add("slick-active");
    }
  }

  buildOut(): void {
    const slider = this.$slider.get(0) as Element;
    const slideSelector = this.options.slide + ":not(.slick-cloned)";
    const slides = directChildrenMatching(slider, slideSelector);

    this.rememberSlideAttributes(slides);
    addClassName(slides, "slick-slide");
    this.$slides = collectElements(slides);
    this.slideCount = slides.length;

    for (const [index, slide] of slides.entries()) {
      setElementAttribute(slide, "data-slick-index", index);
    }

    slider.classList.add("slick-slider");

    const slideTrack = document.createElement("div");
    slideTrack.className = "slick-track";
    if (this.slideCount === 0) {
      slider.appendChild(slideTrack);
    } else {
      slider.insertBefore(slideTrack, slides[0]);
      for (const slide of slides) {
        slideTrack.appendChild(slide);
      }
    }
    this.$slideTrack = collectElements(slideTrack);

    const list = document.createElement("div");
    list.className = "slick-list";
    slider.insertBefore(list, slideTrack);
    list.appendChild(slideTrack);
    this.$list = collectElements(list);
    slideTrack.style.opacity = "0";

    if (
      this.options.centerMode === true ||
      this.options.swipeToSlide === true
    ) {
      this.options.slidesToScroll = 1;
    }

    for (const image of slider.querySelectorAll<HTMLImageElement>(
      "img[data-lazy]",
    )) {
      if (!image.hasAttribute("src")) image.classList.add("slick-loading");
    }

    this.setupInfinite();
    this.buildArrows();
    this.buildDots();
    this.updateDots();
    this.setSlideClasses(
      typeof this.currentSlide === "number" ? this.currentSlide : 0,
    );

    if (this.options.draggable === true) list.classList.add("draggable");
  }

  buildRows(): void {
    const slider = this.$slider.get(0) as HTMLElement | undefined;
    this.builtRows = false;
    if (!slider || this.options.rows <= 0) return;
    this.builtRows = true;

    const newSlides = document.createDocumentFragment();
    const originalSlides = Array.from(slider.children);
    const slidesPerSection = this.options.slidesPerRow * this.options.rows;
    const numOfSlides = Math.ceil(originalSlides.length / slidesPerSection);
    const slideWidth = 100 / this.options.slidesPerRow + "%";

    for (let sectionIndex = 0; sectionIndex < numOfSlides; sectionIndex += 1) {
      const slide = document.createElement("div");

      for (let rowIndex = 0; rowIndex < this.options.rows; rowIndex += 1) {
        const row = document.createElement("div");

        for (
          let columnIndex = 0;
          columnIndex < this.options.slidesPerRow;
          columnIndex += 1
        ) {
          const targetIndex =
            sectionIndex * slidesPerSection +
            (rowIndex * this.options.slidesPerRow + columnIndex);
          const targetSlide = originalSlides[targetIndex] as
            | HTMLElement
            | undefined;
          if (!targetSlide) continue;

          this.rowStyles.set(targetSlide, targetSlide.getAttribute("style"));
          targetSlide.style.width = slideWidth;
          targetSlide.style.display = "inline-block";
          row.appendChild(targetSlide);
        }

        slide.appendChild(row);
      }

      newSlides.appendChild(slide);
    }

    slider.replaceChildren();
    slider.appendChild(newSlides);
  }

  checkResponsive(initial?: boolean, forceUpdate?: boolean): void {
    let targetBreakpoint: number | null = null;
    let respondToWidth = 0;
    let triggerBreakpoint: number | null | false = false;
    const sliderWidth = getContentWidth(
      this.$slider.get(0) as Element | undefined,
    );
    const windowWidth = getContentWidth(window);

    if (this.respondTo === "window") respondToWidth = windowWidth;
    else if (this.respondTo === "slider") respondToWidth = sliderWidth;
    else if (this.respondTo === "min")
      respondToWidth = Math.min(windowWidth, sliderWidth);

    if (
      this.options.responsive &&
      this.options.responsive.length &&
      this.options.responsive !== null
    ) {
      targetBreakpoint = null;
      for (const breakpoint of this.breakpoints) {
        if (this.originalSettings.mobileFirst ? respondToWidth > breakpoint : respondToWidth < breakpoint) {
          targetBreakpoint = breakpoint;
        }
      }

      if (targetBreakpoint !== null) {
        if (this.activeBreakpoint !== null) {
          if (targetBreakpoint !== this.activeBreakpoint || forceUpdate) {
            this.activeBreakpoint = targetBreakpoint;
            if (this.breakpointSettings[targetBreakpoint] === "unslick") {
              this.unslick(targetBreakpoint);
            } else {
              this.options = Object.assign(
                {},
                this.originalSettings,
                this.breakpointSettings[targetBreakpoint],
              );
              if (initial === true)
                this.currentSlide = this.options.initialSlide;
              this.refresh(initial);
            }
            triggerBreakpoint = targetBreakpoint;
          }
        } else {
          this.activeBreakpoint = targetBreakpoint;
          if (this.breakpointSettings[targetBreakpoint] === "unslick") {
            this.unslick(targetBreakpoint);
          } else {
            this.options = Object.assign(
              {},
              this.originalSettings,
              this.breakpointSettings[targetBreakpoint],
            );
            if (initial === true) this.currentSlide = this.options.initialSlide;
            this.refresh(initial);
          }
          triggerBreakpoint = targetBreakpoint;
        }
      } else {
        if (this.activeBreakpoint !== null) {
          this.activeBreakpoint = null;
          this.options = this.originalSettings;
          if (initial === true) this.currentSlide = this.options.initialSlide;
          this.refresh(initial);
          triggerBreakpoint = targetBreakpoint;
        }
      }
      if (!initial && triggerBreakpoint !== false) {
        fireEvent(this.$slider, "breakpoint", [this, triggerBreakpoint]);
      }
    }
  }

  changeSlide(event: ChangeEvent, dontAnimate?: boolean): void {
    let target = event.currentTarget as HTMLElement | null;
    let indexOffset, slideOffset, unevenOffset;

    if (target?.matches("a")) event.preventDefault?.();
    if (!target?.matches("li")) {
      target = closestMatchingElement(target, "li");
    }

    unevenOffset = this.slideCount % this.options.slidesToScroll !== 0;
    indexOffset = unevenOffset
      ? 0
      : (this.slideCount - this.currentSlide) % this.options.slidesToScroll;

    switch (event.data.message) {
      case "previous":
        slideOffset =
          indexOffset === 0
            ? this.options.slidesToScroll
            : this.options.slidesToShow - indexOffset;
        if (this.slideCount > this.options.slidesToShow) {
          this.slideHandler(
            this.currentSlide - slideOffset,
            false,
            dontAnimate,
          );
        }
        break;
      case "next":
        slideOffset =
          indexOffset === 0 ? this.options.slidesToScroll : indexOffset;
        if (this.slideCount > this.options.slidesToShow) {
          this.slideHandler(
            this.currentSlide + slideOffset,
            false,
            dontAnimate,
          );
        }
        break;
      case "index": {
        const idx =
          event.data.index === 0
            ? 0
            : event.data.index ||
              elementSiblingIndex(target) * this.options.slidesToScroll;
        this.slideHandler(this.checkNavigable(idx), false, dontAnimate);
        (target?.firstElementChild as HTMLElement | null)?.focus?.();
        break;
      }
      default:
        return;
    }
  }

  checkNavigable(index: number): number {
    const navigables = this.getNavigableIndexes();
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

  cleanUpEvents(): void {
    if (this.$dots !== null) {
      const dotItems = directDotItems(this.$dots);
      removeEventListenerFromTargets(dotItems, "click", this._changeSlideIndex);
      removeEventListenerFromTargets(
        dotItems,
        "mouseenter",
        this._interruptTrue as EventListener,
      );
      removeEventListenerFromTargets(
        dotItems,
        "mouseleave",
        this._interruptFalse as EventListener,
      );
      if (this.options.accessibility === true) {
        this.$dots!.get(0)?.removeEventListener(
          "keydown",
          this._keyHandler as EventListener,
        );
      }
    }

    const slider = this.$slider.get(0) as Element | undefined;
    slider?.removeEventListener("focusin", this._focusin as EventListener);
    slider?.removeEventListener("focusout", this._focusout as EventListener);

    {
      // Options may already describe a new responsive breakpoint. Clean up
      // the controls that were actually bound by the previous configuration.
      removeEventListenerFromTargets(
        domElements(this.$prevArrow),
        "click",
        this._changeSlidePrevious,
      );
      removeEventListenerFromTargets(
        domElements(this.$nextArrow),
        "click",
        this._changeSlideNext,
      );
      if (this.options.accessibility === true) {
        removeEventListenerFromTargets(
          domElements(this.$prevArrow),
          "keydown",
          this._keyHandler as EventListener,
        );
        removeEventListenerFromTargets(
          domElements(this.$nextArrow),
          "keydown",
          this._keyHandler as EventListener,
        );
      }
    }

    const list = this.$list.get(0) as Element | undefined;
    list?.removeEventListener("touchstart", this._swipeStartEvent);
    list?.removeEventListener("mousedown", this._swipeStartEvent);
    list?.removeEventListener("touchmove", this._swipeMoveEvent);
    list?.removeEventListener("mousemove", this._swipeMoveEvent);
    list?.removeEventListener("touchend", this._swipeEndEvent);
    list?.removeEventListener("mouseup", this._swipeEndEvent);
    list?.removeEventListener("touchcancel", this._swipeEndEvent);
    list?.removeEventListener("mouseleave", this._swipeEndEvent);
    list?.removeEventListener("click", this._clickHandler as EventListener);

    document.removeEventListener(
      "visibilitychange",
      this._instanceVisibility as EventListener,
    );

    this.cleanUpSlideEvents();

    if (this.options.accessibility === true)
      list?.removeEventListener("keydown", this._keyHandler as EventListener);
    if (this.options.focusOnSelect === true) {
      this.unbindFocusOnSelectSlides();
    }

    window.removeEventListener(
      "orientationchange",
      this._instanceOrient as EventListener,
    );
    window.removeEventListener("resize", this._instanceResize as EventListener);

    for (const target of trackDragstartTargets(this.$slideTrack)) {
      target.removeEventListener("dragstart", this._preventDefault);
    }
    window.removeEventListener("load", this._setPosition as EventListener);
    document.removeEventListener("DOMContentLoaded", this._setPosition as EventListener);
  }

  cleanUpSlideEvents(): void {
    const list = this.$list.get(0) as Element | undefined;
    list?.removeEventListener(
      "mouseenter",
      this._interruptTrue as EventListener,
    );
    list?.removeEventListener(
      "mouseleave",
      this._interruptFalse as EventListener,
    );
  }

  cleanUpRows(): void {
    if (this.builtRows) {
      const originalSlideElements: HTMLElement[] = [];
      for (const slide of domElements(this.$slides)) {
        for (const row of Array.from(slide.children)) {
          for (const child of Array.from(row.children)) {
            if (child instanceof HTMLElement) {
              originalSlideElements.push(child);
            }
          }
        }
      }
      const slider = this.$slider.get(0) as Element | undefined;

      for (const slide of originalSlideElements) {
        if (this.rowStyles.has(slide)) {
          setElementAttribute(slide, "style", this.rowStyles.get(slide) ?? null);
        }
      }
      slider?.replaceChildren(...originalSlideElements);
      this.rowStyles.clear();
      this.builtRows = false;
    }
  }

  clickHandler(event: Event): void {
    if (this.shouldClick === false) {
      event.stopImmediatePropagation();
      event.stopPropagation();
      event.preventDefault();
    }
  }

  destroy(refresh?: boolean): void {
    if (this.unslicked) return;
    this.autoPlayClear();
    clearTimeout(this.windowDelay);
    for (const timer of this.pendingTimeouts) clearTimeout(timer);
    this.pendingTimeouts.clear();
    for (const frame of this.pendingFrames) window.cancelAnimationFrame(frame);
    this.pendingFrames.clear();
    this.elementAnimationQueues.clear();
    this.touchObject = {};
    this.cleanUpEvents();

    const slider = this.$slider.get(0) as Element | undefined;
    const prevArrowElements = domElements(this.$prevArrow);
    const nextArrowElements = domElements(this.$nextArrow);
    const slideElements = domElements(this.$slides);
    const slideTrack = this.$slideTrack.get(0) as Element | undefined;
    const list = this.$list.get(0) as Element | undefined;

    this.removeClones();

    if (this.$dots) this.$dots.remove();

    if (prevArrowElements.length) {
      removeClassName(
        prevArrowElements,
        "slick-disabled slick-arrow slick-hidden",
      );
      removeAttributesFromElements(
        prevArrowElements,
        "aria-hidden aria-disabled tabindex",
      );
      for (const arrow of prevArrowElements) {
        if (arrow instanceof HTMLElement) arrow.style.display = "";
      }
      if (this.htmlExpr.test(this.options.prevArrow as string))
        this.$prevArrow.remove();
    }

    if (nextArrowElements.length) {
      removeClassName(
        nextArrowElements,
        "slick-disabled slick-arrow slick-hidden",
      );
      removeAttributesFromElements(
        nextArrowElements,
        "aria-hidden aria-disabled tabindex",
      );
      for (const arrow of nextArrowElements) {
        if (arrow instanceof HTMLElement) arrow.style.display = "";
      }
      if (this.htmlExpr.test(this.options.nextArrow as string))
        this.$nextArrow.remove();
    }

    if (slideElements.length) {
      removeClassName(
        slideElements,
        "slick-slide slick-active slick-center slick-visible slick-current",
      );
      for (const slide of slideElements) {
        const attributes = this.slideAttributes.get(slide);
        if (!attributes) continue;
        for (const [index, name] of SLIDE_ATTRIBUTES.entries()) {
          // Leave application-owned classes added while Slick was active.
          if (name === "class" && slide.classList.length) continue;
          const value = attributes[index];
          // Read the live attribute before removing it so pending CSSOM
          // writes are reflected in the style attribute.
          if (slide.getAttribute(name) !== value) {
            setElementAttribute(slide, name, value);
          }
        }
      }
      directChildrenMatching(
        slideTrack ?? document.createElement("div"),
        this.options.slide,
      ).forEach((element) => {
        element.remove();
      });
      if (slider) appendSlickContent(slider, this.$slides);
    }
    // Empty sliders have wrappers too.
    slideTrack?.remove();
    list?.remove();
    this.shortCenterAdaptiveHeight = false;

    this.slideAttributes = new WeakMap();
    this.cleanUpRows();
    for (const descendant of this.element.querySelectorAll(ADA_FOCUSABLE_SELECTOR)) {
      if (descendant.closest(".slick-slider") !== this.element) continue;
      const tabIndex = this.descendantTabIndexes.get(descendant);
      if (tabIndex !== undefined) setElementAttribute(descendant, "tabindex", tabIndex);
    }
    this.descendantTabIndexes = new WeakMap();
    this.restoreDirection();
    removeClassName(
      domElements(this.$slider),
      "slick-slider slick-initialized slick-dotted slick-vertical",
    );
    if (slider && !slider.classList.length) {
      setElementAttribute(slider, "class", this.originalRootClass);
    }

    this.animating = false;
    this.unslicked = true;
    if (slider && instances.get(slider) === this) instances.delete(slider);
    if (slider && (slider as SlickElement).slick === this) delete (slider as SlickElement).slick;
    if (!refresh) fireEvent(this.$slider, "destroy", [this]);
  }

  disableTransition(slide?: number): void {
    const slideTrack = this.$slideTrack.get(0) as HTMLElement | undefined;
    const slideElement = this.$slides.get(slide ?? 0) as
      | HTMLElement
      | undefined;
    if (!this.transitionType) return;

    if (this.options.fade === false) {
      if (slideTrack) {
        slideTrack.style.transition = "";
      }
    } else if (slideElement) {
      slideElement.style.transition = "";
    }
  }

  fadeSlide(slideIndex: number, callback?: () => void): void {
    const slide = this.$slides.get(slideIndex) as HTMLElement | undefined;
    if (!slide) {
      callback?.();
      return;
    }

    if (this.options.useCSS === false) {
      slide.style.zIndex = String(this.options.zIndex);
      this.animateElement(slide, "opacity", 1, callback);
      return;
    }
    if (this.options.speed <= 0) {
      slide.style.zIndex = String(this.options.zIndex);
      slide.style.opacity = "1";
      callback?.();
      return;
    }

    this.applyTransition(slideIndex);
    slide.style.opacity = "1";
    slide.style.zIndex = String(this.options.zIndex);
    this.schedule(() => {
      this.disableTransition(slideIndex);
      callback?.();
    }, this.options.speed);
  }

  fadeSlideOut(slideIndex: number): void {
    const slide = this.$slides.get(slideIndex) as HTMLElement | undefined;
    if (!slide) return;

    if (this.options.useCSS === false) {
      slide.style.zIndex = String(this.options.zIndex - 2);
      this.animateElement(slide, "opacity", 0);
      return;
    }
    if (this.options.speed <= 0) {
      slide.style.opacity = "0";
      slide.style.zIndex = String(this.options.zIndex - 2);
      return;
    }

    this.applyTransition(slideIndex);
    slide.style.opacity = "0";
    slide.style.zIndex = String(this.options.zIndex - 2);
  }

  filterSlides(filter: SlickFilter): void {
    this.slickFilter(filter);
  }
  slickFilter(filter: SlickFilter): void {
    if (filter !== null) {
      this.$slidesCache = this.$slides;
      this.unload();

      const slideTrack = this.$slideTrack.get(0) as Element | undefined;
      if (!slideTrack) return;

      directTrackSlides(this.$slideTrack, this.options.slide).forEach(
        (slide) => {
          slide.remove();
        },
      );
      domElements(this.$slidesCache!.filter(filter)).forEach((slide) => {
        slideTrack.appendChild(slide);
      });

      this.reinit();
    }
  }

  focusHandlerIn(event: Event): void {
    if (!this.options.pauseOnFocus) return;
    const target = event.target;
    this.schedule(() => {
      if (this.options.pauseOnFocus && target === document.activeElement) {
        this.focussed = true;
        this.autoPlay();
      }
    }, 0);
  }
  focusHandlerOut(_event: Event): void {
    if (this.options.pauseOnFocus) {
      this.focussed = false;
      this.autoPlay();
    }
  }
  focusHandler(): void {
    // Plain DOM focus/blur don't bubble; we use focusin/focusout which do.
    const root = this.$slider.get(0) as Element;
    root.removeEventListener("focusin", this._focusin as EventListener, false);
    root.removeEventListener(
      "focusout",
      this._focusout as EventListener,
      false,
    );
    root.addEventListener("focusin", this._focusin as EventListener, false);
    root.addEventListener("focusout", this._focusout as EventListener, false);
  }

  getCurrent(): number {
    return this.currentSlide;
  }
  slickCurrentSlide(): number {
    return this.currentSlide;
  }

  getDotCount(): number {
    let breakPoint = 0,
      counter = 0,
      pagerQty = 0;
    // Guard against non-positive counts, which made Slick 1.8.1 loop forever.
    const step = Math.max(
      1,
      this.options.slidesToScroll <= this.options.slidesToShow
        ? this.options.slidesToScroll
        : this.options.slidesToShow,
    );
    const scroll = Math.max(1, this.options.slidesToScroll);
    if (this.options.infinite === true) {
      if (this.slideCount <= this.options.slidesToShow) {
        ++pagerQty;
      } else {
        while (breakPoint < this.slideCount) {
          ++pagerQty;
          breakPoint = counter + scroll;
          counter += step;
        }
      }
    } else if (this.options.centerMode === true) {
      pagerQty = this.slideCount;
    } else if (!this.options.asNavFor) {
      pagerQty =
        1 +
        Math.ceil(
          (this.slideCount - this.options.slidesToShow) /
            scroll,
        );
    } else {
      while (breakPoint < this.slideCount) {
        ++pagerQty;
        breakPoint = counter + scroll;
        counter += step;
      }
    }
    return pagerQty - 1;
  }

  /** Match Slick 2.0 center-mode geometry while retaining the configured count. */
  private effectiveSlidesToShow(): number {
    const { centerMode, slidesToShow } = this.options;
    return centerMode && this.slideCount > 0 && this.slideCount <= slidesToShow
      ? this.slideCount
      : slidesToShow;
  }

  getLeft(slideIndex: number): number {
    const slidesToShow = this.effectiveSlidesToShow();
    let targetLeft: number,
      verticalHeight: number,
      verticalOffset = 0,
      targetSlide: HTMLElement | undefined,
      coef: number;

    this.slideOffset = 0;
    verticalHeight = getOuterHeight(
      this.$slides.get(0) as HTMLElement | undefined,
      true,
    );

    if (this.options.infinite === true) {
      if (this.slideCount > slidesToShow) {
        this.slideOffset = this.slideWidth * slidesToShow * -1;
        coef = -1;
        if (
          this.options.vertical === true &&
          this.options.centerMode === true
        ) {
          if (slidesToShow === 2) coef = -1.5;
          else if (slidesToShow === 1) coef = -2;
        }
        verticalOffset = verticalHeight * slidesToShow * coef;
      }
      if (this.slideCount % this.options.slidesToScroll !== 0) {
        if (
          slideIndex + this.options.slidesToScroll > this.slideCount &&
          this.slideCount > slidesToShow
        ) {
          if (slideIndex > this.slideCount) {
            this.slideOffset =
              (slidesToShow - (slideIndex - this.slideCount)) *
              this.slideWidth *
              -1;
            verticalOffset =
              (slidesToShow - (slideIndex - this.slideCount)) *
              verticalHeight *
              -1;
          } else {
            this.slideOffset =
              (this.slideCount % this.options.slidesToScroll) *
              this.slideWidth *
              -1;
            verticalOffset =
              (this.slideCount % this.options.slidesToScroll) *
              verticalHeight *
              -1;
          }
        }
      }
    } else {
      if (slideIndex + slidesToShow > this.slideCount) {
        this.slideOffset =
          (slideIndex + slidesToShow - this.slideCount) *
          this.slideWidth;
        verticalOffset =
          (slideIndex + slidesToShow - this.slideCount) *
          verticalHeight;
      }
    }

    if (this.slideCount <= slidesToShow) {
      this.slideOffset = 0;
      verticalOffset = 0;
    }

    if (
      this.options.centerMode === true &&
      this.slideCount <= slidesToShow
    ) {
      this.slideOffset =
        (this.slideWidth * Math.floor(slidesToShow)) / 2 -
        (this.slideWidth * this.slideCount) / 2;
    } else if (
      this.options.centerMode === true &&
      this.options.infinite === true
    ) {
      this.slideOffset +=
        this.slideWidth * Math.floor(slidesToShow / 2) -
        this.slideWidth;
    } else if (this.options.centerMode === true) {
      this.slideOffset = 0;
      this.slideOffset +=
        this.slideWidth * Math.floor(slidesToShow / 2);
    }

    if (this.options.vertical === false) {
      targetLeft = slideIndex * this.slideWidth * -1 + this.slideOffset;
    } else {
      targetLeft = slideIndex * verticalHeight * -1 + verticalOffset;
      // When all slides fit, the list padding frames the whole track.
      if (this.options.centerMode === true && this.slideCount > slidesToShow) {
        const centerPadding = getComputedPaddingTop(
          this.$list.get(0) as Element | undefined,
        );
        targetLeft +=
          slidesToShow % 2 === 0 ? centerPadding : -centerPadding;
      }
    }

    if (this.options.variableWidth === true) {
      const trackSlides = directTrackSlides(this.$slideTrack, ".slick-slide");
      const slideTrack = this.$slideTrack.get(0) as Element | undefined;
      const list = this.$list.get(0) as Element | undefined;

      if (
        this.slideCount <= slidesToShow ||
        this.options.infinite === false
      ) {
        targetSlide = trackSlides[slideIndex];
      } else {
        targetSlide = trackSlides[slideIndex + slidesToShow];
      }
      let targetSlideEl = targetSlide as HTMLElement | undefined;

      if (this.options.rtl === true) {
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

      if (this.options.centerMode === true) {
        if (
          this.slideCount <= slidesToShow ||
          this.options.infinite === false
        ) {
          targetSlide = trackSlides[slideIndex];
        } else {
          targetSlide = trackSlides[slideIndex + slidesToShow + 1];
        }
        targetSlideEl = targetSlide as HTMLElement | undefined;
        if (this.options.rtl === true) {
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
  slideOffset = 0;

  getOption<K extends keyof SlickOptions>(option: K): SlickOptions[K] {
    return this.options[option];
  }
  slickGetOption<K extends keyof SlickOptions>(option: K): SlickOptions[K] {
    return this.options[option];
  }

  getNavigableIndexes(): number[] {
    let breakPoint = 0,
      counter = 0,
      max: number;
    const indexes: number[] = [];
    if (this.options.infinite === false) {
      max = this.slideCount;
    } else {
      breakPoint = this.options.slidesToScroll * -1;
      counter = this.options.slidesToScroll * -1;
      max = this.slideCount * 2;
    }
    // Guard against non-positive counts, which made Slick 1.8.1 loop forever.
    const step = Math.max(
      1,
      this.options.slidesToScroll <= this.options.slidesToShow
        ? this.options.slidesToScroll
        : this.options.slidesToShow,
    );
    while (breakPoint < max) {
      indexes.push(breakPoint);
      breakPoint = counter + this.options.slidesToScroll;
      counter += step;
    }
    return indexes;
  }

  getSlick(): SlickInstance {
    return this;
  }

  getSlideCount(): number {
    let slidesTraversed: number,
      swipedSlide: HTMLElement | undefined,
      swipeTarget: number,
      centerOffset: number;
    const list = this.$list.get(0) as Element | undefined;
    const trackSlides = directTrackSlides(this.$slideTrack, ".slick-slide");

    centerOffset =
      this.options.centerMode === true
        ? Math.floor(getContentWidth(list) / 2)
        : 0;
    swipeTarget = (this.swipeLeft ?? 0) * -1 + centerOffset;
    if (this.options.swipeToSlide === true) {
      for (const slide of trackSlides) {
        let slideOuterWidth, slideOffset, slideRightBoundary;
        slideOuterWidth = getOuterWidth(slide);
        slideOffset = slide.offsetLeft;
        if (this.options.centerMode !== true)
          slideOffset += slideOuterWidth / 2;
        slideRightBoundary = slideOffset + slideOuterWidth;
        if (swipeTarget < slideRightBoundary) {
          swipedSlide = slide;
          break;
        }
      }

      const swipedIndex = parseInt(
        swipedSlide?.getAttribute("data-slick-index") ??
          String(this.currentSlide),
        10,
      );
      slidesTraversed =
        Math.abs(
          (Number.isNaN(swipedIndex) ? this.currentSlide : swipedIndex) -
            this.currentSlide,
        ) || 1;
      return slidesTraversed;
    } else {
      return this.options.slidesToScroll;
    }
  }

  goTo(slide: number, dontAnimate?: boolean): void {
    this.changeSlide(
      { data: { message: "index", index: parseInt(String(slide), 10) } },
      dontAnimate,
    );
  }
  slickGoTo(slide: number, dontAnimate?: boolean): void {
    this.goTo(slide, dontAnimate);
  }

  init(creation?: boolean): void {
    if (!this.$slider.hasClass("slick-initialized")) {
      this.originalRootClass = this.element.getAttribute("class");
      this.$slider.addClass("slick-initialized");
      this.buildRows();
      this.buildOut();
      this.setProps();
      this.startLoad();
      this.loadSlider();
      this.initializeEvents();
      this.updateArrows();
      this.updateDots();
      this.checkResponsive(true);
      // An initial responsive "unslick" has already torn everything down.
      if (this.unslicked) return;
      this.focusHandler();
    }
    if (creation) fireEvent(this.$slider, "init", [this]);
    if (this.unslicked) return;
    if (this.options.accessibility === true) this.initADA();
    if (this.options.autoplay) {
      this.paused = false;
      this.autoPlay();
    }
  }

  initADA(): void {
    const numDotGroups = directDotItems(this.$dots).length;
    const tabControlIndexes = this.getNavigableIndexes().filter(
      (val) => val >= 0 && val < this.slideCount,
    );
    const originalSlides = domElements(this.$slides);
    const clonedSlides = directTrackSlides(this.$slideTrack, ".slick-cloned");
    const allSlides = originalSlides.concat(clonedSlides);
    const activeSlides = directTrackSlides(this.$slideTrack, ".slick-active");

    this.clearFocusIfSlideWillBeHidden(activeSlides);

    const activeSlideSet = new Set(activeSlides);
    const hiddenSlides = allSlides.filter(
      (slide) => !activeSlideSet.has(slide),
    );

    setAttributesOnElements(hiddenSlides, {
      "aria-hidden": "true",
      tabindex: "-1",
    });
    this.setDescendantTabIndex(hiddenSlides, "-1");
    setAttributesOnElements(activeSlides, { "aria-hidden": "false" });

    if (this.$dots !== null) {
      for (const [i, slide] of originalSlides.entries()) {
        const slideControlIndex = tabControlIndexes.indexOf(i);
        setElementAttributes(slide, {
          role: "tabpanel",
          id: "slick-slide" + this.instanceUid + i,
          tabindex: -1,
        });
        if (slideControlIndex !== -1) {
          const ariaButtonControl =
            "slick-slide-control" + this.instanceUid + slideControlIndex;
          if (document.getElementById(ariaButtonControl)) {
            setElementAttributes(slide, {
              "aria-describedby": ariaButtonControl,
            });
          }
        }
      }

      const dots = this.$dots!.get(0) as Element | undefined;
      if (dots) {
        setElementAttribute(dots, "role", "tablist");
        const dotItems = directDotItems(this.$dots);

        for (const [i, dotItem] of dotItems.entries()) {
          const mappedSlideIndex = tabControlIndexes[i];
          setElementAttributes(dotItem, { role: "presentation" });
          const button = dotItem.querySelector("button");
          if (!button) continue;

          setElementAttributes(button, {
            role: "tab",
            id: "slick-slide-control" + this.instanceUid + i,
            "aria-controls":
              "slick-slide" + this.instanceUid + mappedSlideIndex,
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
      let i = this.currentSlide, max = i + this.options.slidesToShow;
      i < max;
      i++
    ) {
      const slide = originalSlides[i];
      if (!slide) continue;

      if (this.options.focusOnChange) {
        setElementAttributes(slide, { tabindex: "0" });
      } else {
        slide.removeAttribute("tabindex");
      }
    }

    this.activateADA();
  }

  initArrowEvents(): void {
    if (
      this.options.arrows === true &&
      this.slideCount > this.options.slidesToShow
    ) {
      const prevArrowElements = domElements(this.$prevArrow);
      const nextArrowElements = domElements(this.$nextArrow);

      removeEventListenerFromTargets(
        prevArrowElements,
        "click",
        this._changeSlidePrevious,
      );
      removeEventListenerFromTargets(
        nextArrowElements,
        "click",
        this._changeSlideNext,
      );
      addEventListenerToTargets(
        prevArrowElements,
        "click",
        this._changeSlidePrevious,
      );
      addEventListenerToTargets(
        nextArrowElements,
        "click",
        this._changeSlideNext,
      );
      if (this.options.accessibility === true) {
        removeEventListenerFromTargets(
          prevArrowElements,
          "keydown",
          this._keyHandler as EventListener,
        );
        removeEventListenerFromTargets(
          nextArrowElements,
          "keydown",
          this._keyHandler as EventListener,
        );
        addEventListenerToTargets(
          prevArrowElements,
          "keydown",
          this._keyHandler as EventListener,
        );
        addEventListenerToTargets(
          nextArrowElements,
          "keydown",
          this._keyHandler as EventListener,
        );
      }
    }
  }

  initDotEvents(): void {
    if (
      this.options.dots === true &&
      this.slideCount > this.options.slidesToShow
    ) {
      const dotItems = directDotItems(this.$dots);
      removeEventListenerFromTargets(dotItems, "click", this._changeSlideIndex);
      addEventListenerToTargets(dotItems, "click", this._changeSlideIndex);
      if (this.options.accessibility === true) {
        const dots = this.$dots!.get(0);
        dots?.removeEventListener("keydown", this._keyHandler as EventListener);
        dots?.addEventListener("keydown", this._keyHandler as EventListener);
      }
    }
    if (
      this.options.dots === true &&
      this.options.pauseOnDotsHover === true &&
      this.slideCount > this.options.slidesToShow
    ) {
      const dotItems = directDotItems(this.$dots);
      removeEventListenerFromTargets(
        dotItems,
        "mouseenter",
        this._interruptTrue as EventListener,
      );
      removeEventListenerFromTargets(
        dotItems,
        "mouseleave",
        this._interruptFalse as EventListener,
      );
      addEventListenerToTargets(
        dotItems,
        "mouseenter",
        this._interruptTrue as EventListener,
      );
      addEventListenerToTargets(
        dotItems,
        "mouseleave",
        this._interruptFalse as EventListener,
      );
    }
  }

  initSlideEvents(): void {
    if (this.options.pauseOnHover) {
      const list = this.$list.get(0) as Element | undefined;
      list?.removeEventListener(
        "mouseenter",
        this._interruptTrue as EventListener,
      );
      list?.removeEventListener(
        "mouseleave",
        this._interruptFalse as EventListener,
      );
      list?.addEventListener(
        "mouseenter",
        this._interruptTrue as EventListener,
      );
      list?.addEventListener(
        "mouseleave",
        this._interruptFalse as EventListener,
      );
    }
  }

  initializeEvents(): void {
    this.initArrowEvents();
    this.initDotEvents();
    this.initSlideEvents();

    const list = this.$list.get(0) as Element | undefined;

    list?.removeEventListener("touchstart", this._swipeStartEvent);
    list?.removeEventListener("mousedown", this._swipeStartEvent);
    list?.removeEventListener("touchmove", this._swipeMoveEvent);
    list?.removeEventListener("mousemove", this._swipeMoveEvent);
    list?.removeEventListener("touchend", this._swipeEndEvent);
    list?.removeEventListener("mouseup", this._swipeEndEvent);
    list?.removeEventListener("touchcancel", this._swipeEndEvent);
    list?.removeEventListener("mouseleave", this._swipeEndEvent);
    list?.removeEventListener("click", this._clickHandler as EventListener);

    list?.addEventListener("touchstart", this._swipeStartEvent);
    list?.addEventListener("mousedown", this._swipeStartEvent);
    list?.addEventListener("touchmove", this._swipeMoveEvent);
    list?.addEventListener("mousemove", this._swipeMoveEvent);
    list?.addEventListener("touchend", this._swipeEndEvent);
    list?.addEventListener("mouseup", this._swipeEndEvent);
    list?.addEventListener("touchcancel", this._swipeEndEvent);
    list?.addEventListener("mouseleave", this._swipeEndEvent);
    list?.addEventListener("click", this._clickHandler as EventListener);

    document.removeEventListener(
      "visibilitychange",
      this._instanceVisibility as EventListener,
    );
    document.addEventListener(
      "visibilitychange",
      this._instanceVisibility as EventListener,
    );

    if (this.options.accessibility === true)
      list?.addEventListener("keydown", this._keyHandler as EventListener);
    if (this.options.focusOnSelect === true) {
      this.bindFocusOnSelectSlides();
    }

    window.removeEventListener(
      "orientationchange",
      this._instanceOrient as EventListener,
    );
    window.removeEventListener("resize", this._instanceResize as EventListener);
    window.removeEventListener("load", this._setPosition as EventListener);
    window.addEventListener(
      "orientationchange",
      this._instanceOrient as EventListener,
    );
    window.addEventListener("resize", this._instanceResize as EventListener);
    for (const target of trackDragstartTargets(this.$slideTrack)) {
      target.addEventListener("dragstart", this._preventDefault);
    }
    window.addEventListener("load", this._setPosition as EventListener);

    if (typeof document !== "undefined") {
      if (document.readyState !== "loading") this._setPosition();
      else
        document.addEventListener("DOMContentLoaded", this._setPosition, {
          once: true,
        });
    }
  }

  initUI(): void {
    const prevArrowElements = domElements(this.$prevArrow);
    const nextArrowElements = domElements(this.$nextArrow);
    const dotsElement = this.$dots?.get(0) as HTMLElement | undefined;

    if (
      this.options.arrows === true &&
      this.slideCount > this.options.slidesToShow
    ) {
      for (const element of prevArrowElements.concat(nextArrowElements)) {
        if (getComputedStyle(element).display === "none") {
          element.style.display = "";
        }
      }
    }
    if (
      this.options.dots === true &&
      this.slideCount > this.options.slidesToShow
    ) {
      if (dotsElement && getComputedStyle(dotsElement).display === "none") {
        dotsElement.style.display = "";
      }
    }
  }

  keyHandler(event: KeyboardEvent): void {
    const owner = closestMatchingElement(event.target, ".slick-slider");
    if (owner && owner !== this.element) return;
    if (!(event.target instanceof Element) || !event.target.matches("textarea, input, select")) {
      if (event.keyCode === 37 && this.options.accessibility === true) {
        this.changeSlide({
          data: { message: this.options.rtl === true ? "next" : "previous" },
        });
      } else if (event.keyCode === 39 && this.options.accessibility === true) {
        this.changeSlide({
          data: { message: this.options.rtl === true ? "previous" : "next" },
        });
      }
    }
  }

  warnOnUnsupportedLazyLoad(): void {
    if (this.lazyLoadWarningShown || typeof console === "undefined") return;

    const hasLazyImages = !!this.$slider.get(0)?.querySelector("img[data-lazy]");
    if (!hasLazyImages && this.options.lazyLoad === "ondemand") return;

    this.lazyLoadWarningShown = true;
    console.warn(
      '[modern-slick] lazyLoad requires importing "@smartimpact-it/modern-slick-carousel/full".',
    );
  }

  lazyLoad(): void {
    this.warnOnUnsupportedLazyLoad();
  }

  loadSlider(): void {
    const slideTrack = this.$slideTrack.get(0) as HTMLElement | undefined;
    const slider = this.$slider.get(0) as HTMLElement | undefined;

    this.setPosition();
    if (slideTrack) {
      slideTrack.style.opacity = "1";
    }
    slider?.classList.remove("slick-loading");
    this.initUI();
    if (this.options.lazyLoad === "progressive") this.progressiveLazyLoad();
  }

  next(): void {
    this.changeSlide({ data: { message: "next" } });
  }
  slickNext(): void {
    this.next();
  }

  orientationChange(): void {
    this.checkResponsive();
    this.setPosition();
  }

  pause(): void {
    this.autoPlayClear();
    this.paused = true;
  }
  slickPause(): void {
    this.pause();
  }

  play(): void {
    this.autoPlay();
    this.options.autoplay = true;
    this.paused = false;
    this.focussed = false;
    this.interrupted = false;
  }
  slickPlay(): void {
    this.play();
  }

  postSlide(index: number): void {
    if (!this.unslicked) {
      fireEvent(this.$slider, "afterChange", [this, index]);
      if (this.unslicked) return;
      this.animating = false;
      if (this.slideCount > this.options.slidesToShow) this.setPosition();
      this.swipeLeft = null;
      if (this.options.autoplay) this.autoPlay();
      if (this.options.accessibility === true) {
        this.initADA();
        if (this.options.focusOnChange) {
          const currentSlide = this.$slides.get(this.currentSlide) as
            | HTMLElement
            | undefined;
          if (currentSlide) {
            currentSlide.setAttribute("tabindex", "0");
            currentSlide.focus();
          }
        }
      }
    }
  }

  prev(): void {
    this.changeSlide({ data: { message: "previous" } });
  }
  slickPrev(): void {
    this.prev();
  }

  preventDefault(event: Event): void {
    event.preventDefault();
  }

  progressiveLazyLoad(tryCount?: number): void {
    void tryCount;
    this.warnOnUnsupportedLazyLoad();
  }

  refresh(initializing?: boolean): void {
    let currentSlide: number;
    const lastVisibleIndex = this.slideCount - this.options.slidesToShow;
    if (!this.options.infinite && this.currentSlide > lastVisibleIndex) {
      this.currentSlide = lastVisibleIndex;
    }
    if (this.slideCount <= this.options.slidesToShow) this.currentSlide = 0;
    currentSlide = this.currentSlide;

    this.destroy(true);
    Object.assign(this, this.initials, { currentSlide });
    instances.set(this.element, this);
    (this.element as SlickElement).slick = this;
    this.init();

    if (!initializing) {
      this.changeSlide(
        { data: { message: "index", index: currentSlide } },
        false,
      );
    }
  }

  registerBreakpoints(): void {
    let currentBreakpoint: number, l: number;
    const responsiveSettings = this.options.responsive || null;
    if (Array.isArray(responsiveSettings) && responsiveSettings.length) {
      this.respondTo = this.options.respondTo || "window";
      for (const breakpoint in responsiveSettings) {
        l = this.breakpoints.length - 1;
        if (
          Object.prototype.hasOwnProperty.call(responsiveSettings, breakpoint)
        ) {
          currentBreakpoint = responsiveSettings[breakpoint].breakpoint;
          while (l >= 0) {
            // Slick 1.8.1 tested truthiness here, so a 0 breakpoint was
            // re-added on every reinit.
            if (this.breakpoints[l] === currentBreakpoint) {
              this.breakpoints.splice(l, 1);
            }
            l--;
          }
          this.breakpoints.push(currentBreakpoint);
          this.breakpointSettings[currentBreakpoint] =
            responsiveSettings[breakpoint].settings;
        }
      }
      this.breakpoints.sort((a, b) =>
        this.options.mobileFirst ? a - b : b - a,
      );
    }
  }

  reinit(): void {
    this.$slides = collectElements(directTrackSlides(this.$slideTrack, this.options.slide));
    addClassName(domElements(this.$slides), "slick-slide");
    this.slideCount = this.$slides.length;
    if (this.currentSlide >= this.slideCount && this.currentSlide !== 0) {
      this.currentSlide = this.currentSlide - this.options.slidesToScroll;
    }
    if (this.slideCount <= this.options.slidesToShow) this.currentSlide = 0;

    this.registerBreakpoints();
    this.setProps();
    this.setupInfinite();
    this.buildArrows();
    this.updateArrows();
    this.initArrowEvents();
    this.buildDots();
    this.updateDots();
    this.initDotEvents();
    this.cleanUpSlideEvents();
    this.initSlideEvents();
    this.checkResponsive(false, true);
    if (this.unslicked) return;

    if (this.options.focusOnSelect === true) {
      this.bindFocusOnSelectSlides();
    }
    this.setSlideClasses(
      typeof this.currentSlide === "number" ? this.currentSlide : 0,
    );
    this.setPosition();
    this.focusHandler();
    this.paused = !this.options.autoplay;
    this.autoPlay();
    fireEvent(this.$slider, "reInit", [this]);
  }

  resize(): void {
    const windowWidth = getContentWidth(window);

    if (windowWidth !== this.windowWidth) {
      clearTimeout(this.windowDelay);
      this.windowDelay = window.setTimeout(() => {
        this.windowWidth = getContentWidth(window);
        this.checkResponsive();
        if (!this.unslicked) this.setPosition();
      }, 50);
    }
  }

  removeSlide(index: number | boolean, removeBefore?: boolean, removeAll?: boolean): boolean | void {
    return this.slickRemove(index, removeBefore, removeAll);
  }
  slickRemove(index: number | boolean, removeBefore?: boolean, removeAll?: boolean): boolean | void {
    if (typeof index === "boolean") {
      removeBefore = index;
      index = removeBefore === true ? 0 : this.slideCount - 1;
    } else {
      index = removeBefore === true ? --index : index;
    }
    if (this.slideCount < 1 || index < 0 || index > this.slideCount - 1)
      return false;

    this.unload();

    const slideTrack = this.$slideTrack.get(0) as Element | undefined;
    if (!slideTrack) return false;

    if (removeAll === true) {
      Array.from(slideTrack.children).forEach((child) => {
        child.remove();
      });
    } else {
      const targetSlide = directTrackSlides(
        this.$slideTrack,
        this.options.slide,
      )[index];
      targetSlide?.remove();
    }

    this.$slides = collectElements(reorderTrackSlides(this.$slideTrack, this.options.slide));
    this.$slidesCache = this.$slides;
    this.reinit();
  }

  setCSS(position: number): void {
    const slideTrack = this.$slideTrack.get(0) as HTMLElement | undefined;
    if (!slideTrack || !this.positionProp) return;

    let x: string, y: string;
    if (this.options.rtl === true) position = -position;
    x = this.positionProp === "left" ? Math.ceil(position) + "px" : "0";
    y = this.positionProp === "top" ? Math.ceil(position) + "px" : "0";

    if (this.transformsEnabled === false) {
      slideTrack.style[this.positionProp] = position + "px";
    } else {
      slideTrack.style.transform = this.options.useCSS
        ? "translate3d(" + x + ", " + y + ", 0)"
        : "translate(" + x + ", " + y + ")";
    }
  }

  setDimensions(): void {
    const slidesToShow = this.effectiveSlidesToShow();
    const list = this.$list.get(0) as HTMLElement | undefined;
    const slideTrack = this.$slideTrack.get(0) as HTMLElement | undefined;
    const firstSlide = this.$slides.get(0) as HTMLElement | undefined;
    const trackSlides = slideTrack
      ? directChildrenMatching(slideTrack, ".slick-slide")
      : [];

    if (!list || !slideTrack) return;

    // A one-slide center layout can apply adaptive height even when the
    // configured count is higher. Release that height before remeasuring.
    if (this.shortCenterAdaptiveHeight && (
      slidesToShow !== 1 || !this.options.adaptiveHeight ||
      this.options.vertical || !firstSlide
    )) {
      list.style.height = "";
      this.shortCenterAdaptiveHeight = false;
    }

    if (!firstSlide) return;

    const firstSlideOuterHeight = getOuterHeight(firstSlide, true);

    if (this.options.vertical === false) {
      if (this.options.centerMode === true) {
        list.style.padding = "0px " + this.options.centerPadding;
      }
    } else {
      list.style.height =
        firstSlideOuterHeight * slidesToShow + "px";
      if (this.options.centerMode === true) {
        list.style.padding = this.options.centerPadding + " 0px";
      }
    }

    this.listWidth = getContentWidth(list);
    this.listHeight = getContentHeight(list);

    if (
      this.options.vertical === false &&
      this.options.variableWidth === false
    ) {
      this.slideWidth = Math.ceil(this.listWidth / slidesToShow);
      slideTrack.style.width =
        Math.ceil(this.slideWidth * trackSlides.length) + "px";
    } else if (this.options.variableWidth === true) {
      slideTrack.style.width = 5000 * this.slideCount + "px";
    } else {
      this.slideWidth = Math.ceil(this.listWidth);
      slideTrack.style.height =
        Math.ceil(firstSlideOuterHeight * trackSlides.length) + "px";
    }

    const offset =
      getOuterWidth(firstSlide, true) - getContentWidth(firstSlide);
    if (this.options.variableWidth === false) {
      for (const slide of trackSlides) {
        slide.style.width = this.slideWidth - offset + "px";
      }
    }
  }

  setFade(): void {
    let targetLeft: number;
    const slides = domElements(this.$slides);

    slides.forEach((element, index) => {
      targetLeft = this.slideWidth * index * -1;
      if (this.options.rtl === true) {
        element.style.position = "relative";
        element.style.right = targetLeft + "px";
        element.style.left = "";
        element.style.top = "0px";
        element.style.zIndex = String(this.options.zIndex - 2);
        element.style.opacity = "0";
      } else {
        element.style.position = "relative";
        element.style.left = targetLeft + "px";
        element.style.right = "";
        element.style.top = "0px";
        element.style.zIndex = String(this.options.zIndex - 2);
        element.style.opacity = "0";
      }
    });

    const currentSlide = slides[this.currentSlide];
    if (currentSlide) {
      currentSlide.style.zIndex = String(this.options.zIndex - 1);
      currentSlide.style.opacity = "1";
    }
  }

  setHeight(): void {
    if (
      this.effectiveSlidesToShow() === 1 &&
      this.options.adaptiveHeight === true &&
      this.options.vertical === false
    ) {
      const currentSlide = this.$slides.get(this.currentSlide) as
        | HTMLElement
        | undefined;
      const list = this.$list.get(0) as HTMLElement | undefined;
      if (!currentSlide || !list) return;

      const targetHeight = getOuterHeight(currentSlide, true);
      list.style.height = targetHeight + "px";
      this.shortCenterAdaptiveHeight = this.options.slidesToShow !== 1;
    }
  }

  setOption<K extends keyof SlickOptions>(option: K, value: SlickOptions[K], refresh?: boolean): void;
  setOption(options: Partial<SlickOptions>, refresh?: boolean): void;
  setOption(option: keyof SlickOptions | Partial<SlickOptions>, value?: SlickOptions[keyof SlickOptions], refresh = false): void {
    this.updateOptions(option, value, refresh);
  }

  slickSetOption<K extends keyof SlickOptions>(option: K, value: SlickOptions[K], refresh?: boolean): void;
  slickSetOption(options: Partial<SlickOptions>, refresh?: boolean): void;
  slickSetOption(option: keyof SlickOptions | Partial<SlickOptions>, value?: SlickOptions[keyof SlickOptions], refresh = false): void {
    this.updateOptions(option, value, refresh);
  }

  private updateOptions(option: keyof SlickOptions | Partial<SlickOptions>, value?: SlickOptions[keyof SlickOptions], refresh = false): void {
    if (typeof option === "object" && option !== null) {
      Object.assign(this.options, option);
      refresh = value === true;
    } else if (option === "responsive" && Array.isArray(value)) {
      const settings = this.options.responsive ?? [];
      for (const block of value as SlickResponsiveBlock[]) {
        for (let i = settings.length - 1; i >= 0; i--) {
          if (settings[i].breakpoint === block.breakpoint) settings.splice(i, 1);
        }
        settings.push(block);
      }
      this.options.responsive = settings;
    } else if (typeof option === "string" && value !== undefined) {
      Object.assign(this.options, { [option]: value });
    }
    if (refresh) {
      this.unload();
      this.reinit();
    }
  }

  setPosition(): void {
    if (this.unslicked) return;
    this.setDimensions();
    this.setHeight();
    if (this.options.fade === false)
      this.setCSS(this.getLeft(this.currentSlide));
    else this.setFade();
    fireEvent(this.$slider, "setPosition", [this]);
  }

  setProps(): void {
    this.syncDirection();
    const bodyStyle = document.body.style;
    const slider = this.$slider.get(0) as HTMLElement | undefined;
    this.positionProp = this.options.vertical === true ? "top" : "left";
    if (slider) {
      if (this.positionProp === "top") slider.classList.add("slick-vertical");
      else slider.classList.remove("slick-vertical");
    }

    if (this.options.fade) {
      if (typeof this.options.zIndex === "number") {
        if (this.options.zIndex < 3) this.options.zIndex = 3;
      } else {
        this.options.zIndex = this.defaults.zIndex;
      }
    }

    if (bodyStyle.transform !== undefined) {
      this.animType = "transform";
      this.transformType = "transform";
      this.transitionType = "transition";
    } else {
      this.animType = false;
      this.transformType = null;
      this.transitionType = null;
    }
    this.transformsEnabled =
      this.options.useTransform && this.animType === "transform";
  }

  clearFocusIfSlideWillBeHidden(visibleSlides: Dom | Element[]): void {
    const slider = this.$slider.get(0) as HTMLElement | undefined;
    const activeElement = document.activeElement as HTMLElement | null;
    if (!slider || !activeElement || !slider.contains(activeElement)) return;

    const focusedSlide = directTrackSlides(this.$slideTrack, ".slick-slide")
      .find((slide) => slide.contains(activeElement));
    if (!focusedSlide) return;
    const visibleSlideSet = Array.isArray(visibleSlides)
      ? new Set(visibleSlides)
      : new Set(domElements(visibleSlides));
    if (visibleSlideSet.has(focusedSlide)) return;

    activeElement.blur?.();
  }

  bindFocusOnSelectSlides(): void {
    if (this.options.focusOnSelect !== true) return;

    addEventListenerToTargets(
      directTrackSlides(this.$slideTrack),
      "click",
      this._selectHandler as EventListener,
    );
  }

  unbindFocusOnSelectSlides(): void {
    removeEventListenerFromTargets(
      directTrackSlides(this.$slideTrack),
      "click",
      this._selectHandler as EventListener,
    );
  }

  setSlideClasses(index: number): void {
    let centerOffset: number, indexOffset: number, remainder: number;
    const allSlides = directTrackSlides(this.$slideTrack, ".slick-slide");
    const originalSlides = domElements(this.$slides);
    const currentSlide = originalSlides[index];

    removeClassName(allSlides, "slick-active slick-center slick-current");
    currentSlide?.classList.add("slick-current");

    if (this.options.centerMode === true) {
      const evenCoef = this.options.slidesToShow % 2 === 0 ? 1 : 0;
      centerOffset = Math.floor(this.options.slidesToShow / 2);

      // When every slide fits, there are no clones. Preserve the requested
      // slidesToShow so adding slides or crossing breakpoints still works.
      if (this.slideCount <= this.options.slidesToShow) {
        addClassName(originalSlides, "slick-active");
      } else if (this.options.infinite === true) {
        if (
          index >= centerOffset &&
          index <= this.slideCount - 1 - centerOffset
        ) {
          addClassToSlice(
            originalSlides,
            index - centerOffset + evenCoef,
            index + centerOffset + 1,
            "slick-active",
          );
        } else {
          indexOffset = this.options.slidesToShow + index;
          addClassToSlice(
            allSlides,
            indexOffset - centerOffset + 1 + evenCoef,
            indexOffset + centerOffset + 2,
            "slick-active",
          );
        }

        if (index === 0) {
          allSlides[
            this.options.slidesToShow + this.slideCount + 1
          ]?.classList.add("slick-center");
        } else if (index === this.slideCount - 1) {
          allSlides[this.options.slidesToShow]?.classList.add("slick-center");
        }
      } else {
        addClassToSlice(
          originalSlides,
          Math.max(0, index - centerOffset + evenCoef),
          Math.min(this.slideCount, index + centerOffset + 1),
          "slick-active",
        );
      }
      currentSlide?.classList.add("slick-center");
    } else {
      if (index >= 0 && index <= this.slideCount - this.options.slidesToShow) {
        addClassToSlice(
          originalSlides,
          index,
          index + this.options.slidesToShow,
          "slick-active",
        );
      } else if (allSlides.length <= this.options.slidesToShow) {
        addClassName(allSlides, "slick-active");
      } else {
        remainder = this.slideCount % this.options.slidesToShow;
        indexOffset =
          this.options.infinite === true
            ? this.options.slidesToShow + index
            : index;

        if (
          this.options.slidesToShow === this.options.slidesToScroll &&
          this.slideCount - index < this.options.slidesToShow
        ) {
          addClassToSlice(
            allSlides,
            indexOffset - (this.options.slidesToShow - remainder),
            indexOffset + remainder,
            "slick-active",
          );
        } else {
          addClassToSlice(
            allSlides,
            indexOffset,
            indexOffset + this.options.slidesToShow,
            "slick-active",
          );
        }
      }
    }

    const visibleSlides = allSlides.filter((slide) =>
      slide.classList.contains("slick-active"),
    );
    this.clearFocusIfSlideWillBeHidden(visibleSlides);
    const visibleSlideSet = new Set(visibleSlides);
    for (const slide of allSlides) {
      setElementAttribute(
        slide,
        "aria-hidden",
        visibleSlideSet.has(slide) ? "false" : "true",
      );
    }

    if (
      this.options.lazyLoad === "ondemand" ||
      this.options.lazyLoad === "anticipated"
    ) {
      this.lazyLoad();
    }
  }

  setupInfinite(): void {
    let i: number, slideIndex: number | null, infiniteCount: number;
    const slideTrack = this.$slideTrack.get(0) as HTMLElement | undefined;
    if (this.options.fade === true) this.options.centerMode = false;

    if (this.options.infinite === true && this.options.fade === false) {
      slideIndex = null;
      if (slideTrack && this.slideCount > this.options.slidesToShow) {
        infiniteCount =
          this.options.centerMode === true
            ? this.options.slidesToShow + 1
            : this.options.slidesToShow;
        for (i = this.slideCount; i > this.slideCount - infiniteCount; i -= 1) {
          slideIndex = i - 1;
          const sourceSlide = this.$slides.get(slideIndex) as
            | HTMLElement
            | undefined;
          if (!sourceSlide) continue;

          const clone = this.createClone(sourceSlide, slideIndex - this.slideCount);
          slideTrack.prepend(clone);
          this.initializeClone(clone, sourceSlide);
        }
        for (i = 0; i < infiniteCount + this.slideCount; i += 1) {
          slideIndex = i;
          const sourceSlide = this.$slides.get(slideIndex) as
            | HTMLElement
            | undefined;
          if (!sourceSlide) continue;

          const clone = this.createClone(sourceSlide, slideIndex + this.slideCount);
          slideTrack.append(clone);
          this.initializeClone(clone, sourceSlide);
        }
      }
    }
  }

  interrupt(toggle: boolean): void {
    if (!toggle) this.autoPlay();
    this.interrupted = toggle;
  }

  selectHandler(event: Event): void {
    const targetSlide = closestSlickSlide(event.target);
    let index = parseInt(
      targetSlide?.getAttribute("data-slick-index") ?? "0",
      10,
    );
    if (Number.isNaN(index)) index = 0;
    if (this.slideCount <= this.options.slidesToShow) {
      this.slideHandler(index, false, true);
      return;
    }
    this.slideHandler(index);
  }

  slideHandler(index: number, sync?: boolean, dontAnimate?: boolean): void {
    let targetSlide: number,
      animSlide: number,
      oldSlide: number,
      slideLeft: number,
      targetLeft: number | null = null,
      navTarget: Slick | null;
    sync = sync || false;

    if (this.unslicked || this.slideCount === 0) return;
    if (this.animating === true && this.options.waitForAnimate === true) return;
    if (this.options.fade === true && this.currentSlide === index) return;
    if (sync === false) this.asNavFor(index);

    targetSlide = index;
    targetLeft = this.getLeft(targetSlide);
    slideLeft = this.getLeft(this.currentSlide);
    this.currentLeft = this.swipeLeft === null ? slideLeft : this.swipeLeft;

    if (
      this.options.infinite === false &&
      this.options.centerMode === false &&
      (index < 0 || index > this.getDotCount() * this.options.slidesToScroll)
    ) {
      if (this.options.fade === false) {
        targetSlide = this.currentSlide;
        if (
          dontAnimate !== true &&
          this.slideCount > this.options.slidesToShow
        ) {
          this.animateSlide(slideLeft, () => {
            this.postSlide(targetSlide);
          });
        } else {
          this.postSlide(targetSlide);
        }
      }
      return;
    } else if (
      this.options.infinite === false &&
      this.options.centerMode === true &&
      (index < 0 || index > this.slideCount - this.options.slidesToScroll)
    ) {
      if (this.options.fade === false) {
        targetSlide = this.currentSlide;
        if (
          dontAnimate !== true &&
          this.slideCount > this.options.slidesToShow
        ) {
          this.animateSlide(slideLeft, () => {
            this.postSlide(targetSlide);
          });
        } else {
          this.postSlide(targetSlide);
        }
      }
      return;
    }

    if (this.options.autoplay) this.autoPlayClear();

    if (targetSlide < 0) {
      if (this.slideCount % this.options.slidesToScroll !== 0)
        animSlide =
          this.slideCount - (this.slideCount % this.options.slidesToScroll);
      else animSlide = this.slideCount + targetSlide;
    } else if (targetSlide >= this.slideCount) {
      if (this.slideCount % this.options.slidesToScroll !== 0) animSlide = 0;
      else animSlide = targetSlide - this.slideCount;
    } else {
      animSlide = targetSlide;
    }

    this.animating = true;
    fireEvent(this.$slider, "beforeChange", [
      this,
      this.currentSlide,
      animSlide,
    ]);
    if (this.unslicked) return;
    oldSlide = this.currentSlide;
    this.currentSlide = animSlide;
    this.setSlideClasses(this.currentSlide);

    if (this.options.asNavFor) {
      navTarget = (this.getNavTarget()?.get(0) as SlickElement | undefined)?.slick ?? null;
      if (navTarget && navTarget.slideCount <= navTarget.options.slidesToShow) {
        navTarget.setSlideClasses(this.currentSlide);
      }
    }

    this.updateDots();
    this.updateArrows();

    if (this.options.fade === true) {
      if (dontAnimate !== true) {
        this.fadeSlideOut(oldSlide);
        this.fadeSlide(animSlide, () => this.postSlide(animSlide));
      } else {
        this.postSlide(animSlide);
      }
      this.animateHeight();
      return;
    }

    if (dontAnimate !== true && this.slideCount > this.options.slidesToShow) {
      this.animateSlide(targetLeft, () => this.postSlide(animSlide));
    } else {
      this.postSlide(animSlide);
    }
  }

  startLoad(): void {
    const prevArrowElements = domElements(this.$prevArrow);
    const nextArrowElements = domElements(this.$nextArrow);
    const dotsElement = this.$dots?.get(0) as HTMLElement | undefined;
    const slider = this.$slider.get(0) as HTMLElement | undefined;

    if (
      this.options.arrows === true &&
      this.slideCount > this.options.slidesToShow
    ) {
      for (const element of prevArrowElements.concat(nextArrowElements)) {
        element.style.display = "none";
      }
    }
    if (
      this.options.dots === true &&
      this.slideCount > this.options.slidesToShow
    ) {
      if (dotsElement) {
        dotsElement.style.display = "none";
      }
    }
    slider?.classList.add("slick-loading");
  }

  swipeDirection(): string {
    let xDist: number, yDist: number, r: number, swipeAngle: number;
    const { startX, startY, curX, curY } = this.touchObject;
    if (startX === undefined || startY === undefined || curX === undefined || curY === undefined) return "vertical";
    xDist = startX - curX;
    yDist = startY - curY;
    r = Math.atan2(yDist, xDist);
    swipeAngle = Math.round((r * 180) / Math.PI);
    if (swipeAngle < 0) swipeAngle = 360 - Math.abs(swipeAngle);

    if (swipeAngle <= 45 && swipeAngle >= 0)
      return this.options.rtl === false ? "left" : "right";
    if (swipeAngle <= 360 && swipeAngle >= 315)
      return this.options.rtl === false ? "left" : "right";
    if (swipeAngle >= 135 && swipeAngle <= 225)
      return this.options.rtl === false ? "right" : "left";
    if (this.options.verticalSwiping === true) {
      if (swipeAngle >= 35 && swipeAngle <= 135) return "down";
      else return "up";
    }
    return "vertical";
  }

  swipeEnd(_event: PointerEventData): boolean | void {
    let slideCount: number = 0,
      direction: string;
    this.dragging = false;
    this.swiping = false;
    if (this.scrolling) {
      this.scrolling = false;
      return false;
    }
    this.interrupted = false;
    this.shouldClick = (this.touchObject.swipeLength ?? 0) <= 10;
    if (this.touchObject.curX === undefined) return false;

    if (this.touchObject.edgeHit === true) {
      fireEvent(this.$slider, "edge", [this, this.swipeDirection()]);
    }

    if (this.touchObject.swipeLength !== undefined && this.touchObject.minSwipe !== undefined && this.touchObject.swipeLength >= this.touchObject.minSwipe) {
      direction = this.swipeDirection();
      switch (direction) {
        case "left":
        case "down":
          slideCount = this.options.swipeToSlide
            ? this.checkNavigable(this.currentSlide + this.getSlideCount())
            : this.currentSlide + this.getSlideCount();
          this.currentDirection = 0;
          break;
        case "right":
        case "up":
          slideCount = this.options.swipeToSlide
            ? this.checkNavigable(this.currentSlide - this.getSlideCount())
            : this.currentSlide - this.getSlideCount();
          this.currentDirection = 1;
          break;
      }
      if (direction != "vertical") {
        this.slideHandler(slideCount);
        this.touchObject = {};
        fireEvent(this.$slider, "swipe", [this, direction]);
      }
    } else {
      if (this.touchObject.startX !== this.touchObject.curX) {
        this.slideHandler(this.currentSlide);
        this.touchObject = {};
      }
    }
  }

  swipeHandler(event: SwipeEvent): void {
    const listWidth = Number(this.listWidth ?? 0);
    const listHeight = Number(this.listHeight ?? 0);

    // The original code repeats the `swipe === false` check; preserved verbatim.
    if (this.options.swipe === false) {
      return;
    } else if (
      this.options.draggable === false &&
      event.type.indexOf("mouse") !== -1
    ) {
      return;
    }

    this.touchObject.fingerCount =
      event.touches !== undefined ? event.touches.length : 1;
    this.touchObject.minSwipe = listWidth / this.options.touchThreshold;
    if (this.options.verticalSwiping === true) {
      this.touchObject.minSwipe = listHeight / this.options.touchThreshold;
    }
    switch (event.data.action) {
      case "start":
        this.swipeStart(event);
        break;
      case "move":
        this.swipeMove(event);
        break;
      case "end":
        this.swipeEnd(event);
        break;
    }
  }

  swipeMove(event: PointerEventData): boolean | void {
    let edgeWasHit = false,
      curLeft: number,
      swipeDirection: string,
      swipeLength: number,
      positionOffset: number,
      verticalSwipeLength: number;
    const listWidth = Number(this.listWidth ?? 0);
    const listHeight = Number(this.listHeight ?? 0);
    const touches = event.touches !== undefined ? event.touches : null;

    if (!this.dragging || this.scrolling || (touches && touches.length !== 1) ||
        this.touchObject.startX === undefined || this.touchObject.startY === undefined)
      return false;

    curLeft = this.getLeft(this.currentSlide);
    const pointer = getPointerCoordinates(event);
    this.touchObject.curX = pointer.x;
    this.touchObject.curY = pointer.y;
    this.touchObject.swipeLength = Math.round(
      Math.sqrt(Math.pow(this.touchObject.curX - this.touchObject.startX, 2)),
    );
    verticalSwipeLength = Math.round(
      Math.sqrt(Math.pow(this.touchObject.curY - this.touchObject.startY, 2)),
    );

    if (
      !this.options.verticalSwiping &&
      !this.swiping &&
      verticalSwipeLength > 4
    ) {
      this.scrolling = true;
      return false;
    }
    if (this.options.verticalSwiping === true)
      this.touchObject.swipeLength = verticalSwipeLength;
    swipeDirection = this.swipeDirection();
    if (this.touchObject.swipeLength > 4) {
      this.swiping = true;
      if (event.cancelable !== false) event.preventDefault();
    }
    positionOffset =
      (this.options.rtl === false ? 1 : -1) *
      (this.touchObject.curX > this.touchObject.startX ? 1 : -1);
    if (this.options.verticalSwiping === true) {
      positionOffset = this.touchObject.curY > this.touchObject.startY ? 1 : -1;
    }
    swipeLength = this.touchObject.swipeLength;
    this.touchObject.edgeHit = false;
    if (this.options.infinite === false) {
      if (
        (this.currentSlide === 0 && swipeDirection === "right") ||
        (this.currentSlide >= this.getDotCount() && swipeDirection === "left")
      ) {
        swipeLength = this.touchObject.swipeLength * this.options.edgeFriction;
        this.touchObject.edgeHit = true;
      }
    }
    if (this.options.vertical === false) {
      this.swipeLeft = curLeft + swipeLength * positionOffset;
    } else {
      this.swipeLeft =
        curLeft +
        swipeLength *
          (listWidth === 0 ? 0 : listHeight / listWidth) *
          positionOffset;
    }
    if (this.options.verticalSwiping === true) {
      this.swipeLeft = curLeft + swipeLength * positionOffset;
    }
    if (this.options.fade === true || this.options.touchMove === false)
      return false;
    if (this.animating === true) {
      this.swipeLeft = null;
      return false;
    }
    if (this.swipeLeft !== null) this.setCSS(this.swipeLeft);
  }

  swipeStart(event: PointerEventData): boolean | void {
    this.interrupted = true;
    if (
      this.touchObject.fingerCount !== 1 ||
      this.slideCount <= this.options.slidesToShow
    ) {
      this.touchObject = {};
      return false;
    }
    const pointer = getPointerCoordinates(event);
    this.touchObject.startX = this.touchObject.curX = pointer.x;
    this.touchObject.startY = this.touchObject.curY = pointer.y;
    this.dragging = true;
  }

  unfilterSlides(): void {
    this.slickUnfilter();
  }
  slickUnfilter(): void {
    if (this.$slidesCache !== null) {
      this.unload();

      const slideTrack = this.$slideTrack.get(0) as Element | undefined;
      if (!slideTrack) return;

      directTrackSlides(this.$slideTrack, this.options.slide).forEach(
        (slide) => {
          slide.remove();
        },
      );
      domElements(this.$slidesCache).forEach((slide) => {
        slideTrack.appendChild(slide);
      });

      this.reinit();
    }
  }

  unload(): void {
    this.removeClones();

    domElements(this.$dots).forEach((dot) => {
      dot.remove();
    });
    if (
      this.$prevArrow &&
      this.htmlExpr.test(this.options.prevArrow as string)
    ) {
      domElements(this.$prevArrow).forEach((arrow) => {
        arrow.remove();
      });
    }
    if (
      this.$nextArrow &&
      this.htmlExpr.test(this.options.nextArrow as string)
    ) {
      domElements(this.$nextArrow).forEach((arrow) => {
        arrow.remove();
      });
    }

    const slideElements = domElements(this.$slides);
    removeClassName(
      slideElements,
      "slick-slide slick-active slick-visible slick-current",
    );
    setAttributesOnElements(slideElements, { "aria-hidden": "true" });
    slideElements.forEach((slide) => {
      slide.style.width = "";
    });
  }

  unslick(fromBreakpoint?: number): void {
    if (this.unslicked) return;
    fireEvent(this.$slider, "unslick", [this, fromBreakpoint]);
    this.destroy();
  }

  updateArrows(): void {
    if (
      this.options.arrows === true &&
      this.slideCount > this.options.slidesToShow &&
      !this.options.infinite
    ) {
      const prevArrowElements = domElements(this.$prevArrow);
      const nextArrowElements = domElements(this.$nextArrow);

      setArrowDisabledState(prevArrowElements, false);
      setArrowDisabledState(nextArrowElements, false);

      if (this.currentSlide === 0) {
        setArrowDisabledState(prevArrowElements, true);
        setArrowDisabledState(nextArrowElements, false);
      } else if (
        this.currentSlide >= this.slideCount - this.options.slidesToShow &&
        this.options.centerMode === false
      ) {
        setArrowDisabledState(nextArrowElements, true);
        setArrowDisabledState(prevArrowElements, false);
      } else if (
        this.currentSlide >= this.slideCount - 1 &&
        this.options.centerMode === true
      ) {
        setArrowDisabledState(nextArrowElements, true);
        setArrowDisabledState(prevArrowElements, false);
      }
    }
  }

  updateDots(): void {
    const dotsRoot = this.$dots?.get(0);
    if (dotsRoot instanceof Element) {
      const dotItems = Array.from(dotsRoot.querySelectorAll("li"));
      removeClassName(dotItems, "slick-active");

      const activeDotIndex = Math.floor(
        this.currentSlide / this.options.slidesToScroll,
      );
      dotItems[activeDotIndex]?.classList.add("slick-active");
    }
  }

  visibility(): void {
    if (this.options.autoplay) {
      this.interrupted = !!document.hidden;
    }
  }

  /* ============================================================== */
  /* Public event API (matches jQuery's .on/.off so users can bind  */
  /* events to a Slick instance directly: slick.on('afterChange',…) */
  /* ============================================================== */

  on<K extends keyof SlickEventMap>(event: K, handler: (event: CustomEvent<SlickEventMap[K]>, ...args: SlickEventMap[K]) => unknown): this;
  on(event: string, handler: DomEventHandler): this;
  on(event: string, handler: DomEventHandler): this {
    this.$slider.on(event, handler);
    return this;
  }
  off(event?: string, handler?: DomEventHandler): this {
    this.$slider.off(event, handler);
    return this;
  }
}

export default Slick;
