/**
 * modern-slick — TypeScript / native-DOM port of the original slick-carousel.
 *
 * The implementation follows Slick's established logic while targeting native
 * browser APIs. See README.md for the supported API and migration differences.
 */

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
  on?: { [K in keyof SlickEventMap]?: SlickEventHandler<K> };
  signal?: AbortSignal;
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
  observeResize: boolean;
  pauseOnHover: boolean;
  pauseOnFocus: boolean;
  pauseOnDotsHover: boolean;
  pauseOnOutOfView: boolean | number;
  respectReducedMotion: boolean;
  /**
   * Make a responsive `"unslick"` reversible: entering it suspends the carousel (the DOM is
   * restored, the instance stays registered) and leaving it builds the carousel again.
   * Ignored inside `responsive[].settings`.
   */
  reslick: boolean;
  respondTo: "window" | "slider" | "min";
  responsive: SlickResponsiveBlock[] | null;
  rows: number;
  rtl: boolean;
  scrollIndicator?: boolean;
  scrollIndicatorPosition?: "above" | "below";
  scrollIndicatorWidth?: string;
  scrollIndicatorArrows?: "start" | "end" | "around" | "regular";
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
  init: { slick: Slick };
  reInit: { slick: Slick };
  destroy: { slick: Slick };
  unslick: { slick: Slick; breakpoint: number | null };
  breakpoint: { slick: Slick; breakpoint: number | null };
  setPosition: { slick: Slick };
  beforeChange: { slick: Slick; currentSlide: number; nextSlide: number };
  afterChange: { slick: Slick; currentSlide: number };
  swipe: { slick: Slick; direction: SwipeDirection };
  edge: { slick: Slick; direction: SwipeDirection };
  lazyLoaded: { slick: Slick; image: HTMLImageElement; source: string };
  lazyLoadError: { slick: Slick; image: HTMLImageElement; source: string };
  allImagesLoaded: { slick: Slick };
}

type SlickEventName = keyof SlickEventMap;
export type SlickEvent<K extends SlickEventName> = CustomEvent<SlickEventMap[K]>;
type SlickEventHandler<K extends SlickEventName, T extends Slick = Slick> =
  (this: T, detail: SlickEventMap[K]) => unknown;
type SlickDOMEventMap = {
  [K in SlickEventName as `slick:${K}`]: SlickEvent<K>;
};

declare global {
  interface HTMLElementEventMap extends SlickDOMEventMap {}
  interface DocumentEventMap extends SlickDOMEventMap {}
  interface WindowEventMap extends SlickDOMEventMap {}
}

type SwipeDirection = "left" | "right" | "up" | "down";
type EffectiveOptions = Omit<SlickOptions, "on" | "signal"> & { on?: never; signal?: never };
type EventSubscription = {
  name: SlickEventName;
  handler: (detail: never) => unknown;
  unsubscribe: () => void;
};
type PointerGesture = {
  id: number;
  target: Element;
  startX: number;
  startY: number;
  minSwipe: number;
  length: number;
  direction: SwipeDirection;
  axis?: "scroll" | "swipe";
  edgeHit: boolean;
  trackMoved: boolean;
  suppressClick: boolean;
};
type SlideMotion = { index: number; autoplay: boolean; done: boolean; settled: boolean };
type LazyRequest = {
  source: string;
  status: "loading" | "loaded" | "failed";
  notify: () => void;
};

const ADA_FOCUSABLE_SELECTOR =
  "a[href], area[href], button, input, select, textarea, iframe, audio[controls], video[controls], summary, [tabindex], [contenteditable]";
const HTML_EXPR = /^(?:\s*(<[\w\W]+>)[^>]*)$/;
const instances = new WeakMap<Element, Slick>();
const { hasOwnProperty, propertyIsEnumerable } = Object.prototype;
const liveOptions = new Set<string>([
  "autoplay", "autoplaySpeed", "speed", "cssEase", "easing",
  "pauseOnHover", "pauseOnFocus", "pauseOnDotsHover", "swipe", "draggable",
  "touchMove", "touchThreshold", "edgeFriction", "waitForAnimate",
  "focusOnChange", "focusOnSelect", "respectReducedMotion", "zIndex",
  // Read when an "unslick" breakpoint is entered.
  "reslick",
]);
// Instance-level settings that a breakpoint can't override.
const RESPONSIVE_LIFECYCLE_OPTIONS = ["on", "signal", "reslick"] as const;
// The optional bridge shares this dispatch point so it also sees events on
// detached roots and roots constructed through the core entry.
export const slickEventRelays = new Set<{
  [K in SlickEventName]: (detail: SlickEventMap[K]) => void;
}>();
const bridgeUnslickRequests = new WeakSet<Slick>();

export function destroyWithUnslickEvent(slick: Slick): void {
  bridgeUnslickRequests.add(slick);
  slick.destroy();
}

// A descendant can be hidden by both its own carousel and an ancestor carousel.
const suppressedTabIndexes = new WeakMap<Element, { value: string | null; count: number }>();
const CONTROL_ATTRIBUTES = [
  "class", "style", "aria-disabled", "aria-hidden", "tabindex",
  "role", "id", "aria-controls", "aria-label", "aria-selected",
] as const;
const SLIDE_ATTRIBUTES = [
  "class", "style", "aria-hidden", "data-slick-index", "role", "id",
  "aria-describedby", "tabindex",
] as const;

function mergeOptions(base: SlickOptions, ...overrides: Partial<SlickOptions>[]): EffectiveOptions;
function mergeOptions(base: Partial<SlickOptions>, ...overrides: Partial<SlickOptions>[]): Partial<EffectiveOptions>;
function mergeOptions(base: Partial<SlickOptions>, ...overrides: Partial<SlickOptions>[]): Partial<EffectiveOptions> {
  const merged: Record<PropertyKey, unknown> = Object.create(null);
  for (const options of [base, ...overrides]) {
    const source = options as Record<PropertyKey, unknown>;
    for (const key of Reflect.ownKeys(source)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      if (key === "on" || key === "signal") continue;
      if (!propertyIsEnumerable.call(source, key)) continue;
      const value = source[key];
      if (value === undefined) continue;
      merged[key] = key === "responsive" && Array.isArray(value)
        ? stripResponsiveLifecycleOptions(value)
        : value;
    }
  }
  return merged;
}

function stripResponsiveLifecycleOptions(blocks: SlickResponsiveBlock[]): SlickResponsiveBlock[] {
  let cleanBlocks = blocks;
  for (const [index, block] of blocks.entries()) {
    const settings = block?.settings;
    if (!settings || typeof settings !== "object" ||
      !RESPONSIVE_LIFECYCLE_OPTIONS.some((key) => hasOwnProperty.call(settings, key))) continue;
    // Drop lifecycle settings without reading accessors in inactive overrides.
    const descriptors = Object.getOwnPropertyDescriptors(settings);
    for (const key of RESPONSIVE_LIFECYCLE_OPTIONS) delete descriptors[key];
    if (cleanBlocks === blocks) cleanBlocks = blocks.slice();
    cleanBlocks[index] = { ...block, settings: Object.defineProperties({}, descriptors) };
  }
  return cleanBlocks;
}

function resolveTarget(target: Element | string | null | undefined): Element | null | undefined {
  return typeof target === "string" ? document.querySelector(target) : target;
}

function requireTarget(target: Element | string): Element {
  const root = resolveTarget(target);
  if (!root) throw new Error("Slick: target element not found");
  return root;
}

function isElement(target: Element | ArrayLike<Element> | Iterable<Element>): target is Element {
  // A root can belong to another window and have a different Element prototype.
  return "nodeType" in target && target.nodeType === 1;
}

function clearLazyAttributes(image: HTMLImageElement): void {
  for (const name of ["data-lazy", "data-srcset", "data-sizes"]) image.removeAttribute(name);
  image.classList.remove("slick-loading");
}

function fireEvent<K extends SlickEventName>(root: Element, name: K, detail: SlickEventMap[K]): void {
  root.dispatchEvent(new CustomEvent(`slick:${name}`, { bubbles: true, detail }));
  for (const relay of slickEventRelays) {
    try {
      relay[name](detail);
    } catch (error) {
      // Like a DOM listener, a bridge handler reports errors outside the caller.
      queueMicrotask(() => { throw error; });
    }
  }
}

function getElementAttribute(element: Element, name: string): string | null {
  const suppressed = name === "tabindex" ? suppressedTabIndexes.get(element) : undefined;
  return suppressed ? suppressed.value : element.getAttribute(name);
}

function rememberAttributes<T extends Element>(
  snapshots: WeakMap<T, (string | null)[]>,
  element: T,
  names: readonly string[],
): void {
  if (!snapshots.has(element)) {
    snapshots.set(element, names.map((name) => getElementAttribute(element, name)));
  }
}

function setElementAttribute(
  element: Element,
  name: string,
  value: SlickAttributeValue,
): void {
  if (name === "tabindex") {
    const suppressed = suppressedTabIndexes.get(element);
    if (suppressed) {
      suppressed.value = value === null ? null : String(value);
      return;
    }
  }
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
  for (const name of Object.keys(attrs)) setElementAttribute(element, name, attrs[name]);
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
  for (const element of elements) element.classList.add(className);
}

function removeClassName(elements: Iterable<Element>, ...classNames: string[]): void {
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
  if (typeof content === "string") return Array.from(parseHtml(content).children);
  if (content instanceof Node) return [content];
  return content && typeof content.length === "number" ? Array.from(content) : [];
}

function setArrowDisabledState(elements: Element[], disabled: boolean): void {
  // Removing it first keeps the class last, also on an arrow that already had it.
  removeClassName(elements, "slick-disabled");
  if (disabled) addClassName(elements, "slick-disabled");

  setAttributesOnElements(elements, {
    "aria-disabled": disabled ? "true" : "false",
  });
}

function getComputedPaddingTop(element: Element | null | undefined): number {
  if (!(element instanceof HTMLElement)) return 0;

  return parseFloat(getComputedStyle(element).paddingTop || "0") || 0;
}

function pixels(value: string): number {
  return parseFloat(value) || 0;
}

function getPaddingAndBorder(style: CSSStyleDeclaration, axis: "width" | "height"): number {
  return axis === "width"
    ? pixels(style.paddingLeft) + pixels(style.borderLeftWidth) +
      (pixels(style.paddingRight) + pixels(style.borderRightWidth))
    : pixels(style.paddingTop) + pixels(style.borderTopWidth) +
      (pixels(style.paddingBottom) + pixels(style.borderBottomWidth));
}

function getMargin(style: CSSStyleDeclaration, axis: "width" | "height"): number {
  return axis === "width"
    ? pixels(style.marginLeft) + pixels(style.marginRight)
    : pixels(style.marginTop) + pixels(style.marginBottom);
}

function getLayoutSize(
  element: Element | null | undefined,
  axis: "width" | "height",
  box: "content" | "border" | "margin",
): number {
  if (!(element instanceof HTMLElement)) return 0;

  const style = element.ownerDocument.defaultView!.getComputedStyle(element);
  const paddingAndBorder = getPaddingAndBorder(style, axis);
  const value = style[axis];
  const size = parseFloat(value);
  // Computed pixel sizes preserve fractions without applying transforms.
  // Inline boxes can still resolve to `auto`; their offsets are border-box sizes.
  const borderBox = value.endsWith("px") && Number.isFinite(size)
    ? size + (paddingAndBorder === 0 || style.boxSizing === "border-box" ? 0 : paddingAndBorder)
    : axis === "width" ? element.offsetWidth : element.offsetHeight;
  if (box === "content") return Math.max(0, borderBox - paddingAndBorder);
  return Math.max(0, borderBox + (box === "margin" ? getMargin(style, axis) : 0));
}

function getContentWidth(element: Element | null | undefined): number {
  return getLayoutSize(element, "width", "content");
}

function getOuterWidth(element: Element | null | undefined, includeMargin = false): number {
  return getLayoutSize(element, "width", includeMargin ? "margin" : "border");
}

/** The outer width minus the content width. */
function getHorizontalEdges(element: HTMLElement): number {
  const style = getComputedStyle(element);
  const margin = getMargin(style, "width");
  // Reading the width would force a layout. It only matters when a size would be negative.
  // A form's named controls can hide its methods, so check that this is one.
  if (margin >= 0 && typeof element.checkVisibility === "function" && element.checkVisibility()) return getPaddingAndBorder(style, "width") + margin;
  return getOuterWidth(element, true) - getContentWidth(element);
}

function getContentHeight(element: Element | null | undefined): number {
  return getLayoutSize(element, "height", "content");
}

function getOuterHeight(element: Element | null | undefined, includeMargin = false): number {
  return getLayoutSize(element, "height", includeMargin ? "margin" : "border");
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

function owningCarousel(target: EventTarget | null): Slick | undefined {
  let element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  while (element) {
    const instance = instances.get(element);
    if (instance) return instance;
    element = element.parentElement;
  }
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

function directChildrenMatching(
  parent: ParentNode,
  selector?: string,
): HTMLElement[] {
  const children: HTMLElement[] = [];
  for (const child of Array.from(parent.children)) {
    if (child instanceof HTMLElement && (!selector || child.matches(selector))) children.push(child);
  }
  return children;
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
    observeResize: true,
    pauseOnHover: true,
    pauseOnFocus: true,
    pauseOnDotsHover: false,
    pauseOnOutOfView: false,
    respectReducedMotion: true,
    reslick: false,
    respondTo: "window",
    responsive: null,
    rows: 1,
    rtl: false,
    scrollIndicator: false,
    scrollIndicatorPosition: "below",
    scrollIndicatorWidth: "100%",
    scrollIndicatorArrows: "end",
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
  #pageHidden = false;
  #listHovered = false;
  #dotsHovered = false;
  #manuallyPaused = false;
  #outOfView = false;
  #intersectionObserver: IntersectionObserver | null = null;
  #positionProp: "left" | "top" | null = null;
  #suppressClick = false;
  readonly #root: Element;
  readonly #initialSlideExplicit: boolean;
  #rootNodes: Node[];
  #allSlides: HTMLElement[] = [];
  #filter: string | SlickFilterCallback | Set<Element> | null = null;
  #rowContents = new Map<Element, HTMLElement[]>();
  #gridBuilt = false;
  #setupActions: (() => void)[] | null = null;
  #constructing = true;
  #destroyRequested = false;
  // With reslick, an "unslick" breakpoint requests this instead of a destroy.
  #suspendRequested = false;
  #suspended = false;
  #initDispatched = false;
  #transformType: "transform" | null = null;
  #transitionType: "transition" | null = null;
  #windowWidth = 0;
  #layoutWidth = 0;
  #resizeObserver: ResizeObserver | null = null;
  #resizeFrame: number | null = null;
  #forceResize = false;
  #instanceEvents: AbortController | null = null;
  #eventSubscriptions = new Set<EventSubscription>();
  #removeAbortListener?: () => void;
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
  #suppressedDescendants = new Set<Element>();
  #shortCenterAdaptiveHeight = false;

  /** Look up a live carousel on the root or first selector match. */
  static getInstance<T extends typeof Slick>(
    this: T,
    target: Element | string | null | undefined,
  ): InstanceType<T> | undefined {
    const root = resolveTarget(target);
    const instance = root ? instances.get(root) : undefined;
    return instance instanceof this && !instance.destroyed
      ? instance as InstanceType<T>
      : undefined;
  }

  /** Reuse the root's instance of this exact class. Options apply only on creation. */
  static getOrCreateInstance<T extends typeof Slick>(
    this: T,
    target: Element | string,
    options?: Partial<SlickOptions>,
  ): InstanceType<T> {
    const root = requireTarget(target);
    const instance = instances.get(root);
    if (instance) {
      if (Object.getPrototypeOf(instance) !== this.prototype) {
        throw new Error("Slick: target is already initialized by a different class");
      }
      return instance as InstanceType<T>;
    }
    return new this(target, options) as InstanceType<T>;
  }

  static init<T extends typeof Slick>(this: T, target: Element, options?: Partial<SlickOptions>): InstanceType<T>;
  static init<T extends typeof Slick>(
    this: T,
    target: string | ArrayLike<Element> | Iterable<Element>,
    options?: Partial<SlickOptions>,
  ): InstanceType<T>[];
  static init<T extends typeof Slick>(
    this: T,
    target: Element | string | ArrayLike<Element> | Iterable<Element>,
    options?: Partial<SlickOptions>,
  ): InstanceType<T> | InstanceType<T>[] {
    if (typeof target !== "string" && isElement(target)) {
      return this.getOrCreateInstance(target, options);
    }
    const roots = Array.from(typeof target === "string" ? document.querySelectorAll(target) : target);
    return roots.map(root => this.getOrCreateInstance(root, options));
  }

  /** The root element passed to the constructor. */
  get element(): Element { return this.#root; }

  /**
   * Snapshot of the current original slides, excluding loop clones. While suspended, the
   * root's own slide elements, before any filter.
   */
  get slides(): readonly HTMLElement[] {
    return this.#suspended ? this.#unbuiltSlides() : this.#slides.slice();
  }

  get slideCount(): number {
    return this.#suspended ? this.#unbuiltSlides().length : this.#slideCount;
  }
  /** The current slide; while suspended, the slide the carousel resumes at. */
  get currentSlide(): number { return this.#currentSlide; }
  get animating(): boolean { return this.#animating; }
  /** Whether autoplay is manually paused or disabled by the effective option. */
  get paused(): boolean { return this.#manuallyPaused || !this.#options.autoplay; }
  get destroyed(): boolean { return this.#destroyed; }
  /** Whether a `reslick` carousel is unbuilt because the active breakpoint is `"unslick"`. */
  get suspended(): boolean { return this.#suspended; }
  /** Whether the current build has more navigable slides than fit. */
  get scrollable(): boolean {
    return !this.#destroyed && !this.#suspended && this.#slideCount > this.#options.slidesToShow;
  }

  // Without a build, the root's own children are the slides the next build will manage.
  #unbuiltSlides(): HTMLElement[] {
    const selector = this.#options.rows > 0 ? "" : this.#options.slide;
    return directChildrenMatching(this.#root, selector + ":not(.slick-cloned)");
  }

  #slideAt(index: number): HTMLElement | undefined {
    return this.#slides[index < 0 ? this.#slides.length + index : index];
  }

  /** Resolve a rendered slide, including a loop clone, to its source slide. */
  getOriginalSlide(slide: HTMLElement): HTMLElement {
    return this.#cloneSources.get(slide) ?? slide;
  }

  #createClone(original: HTMLElement, index: number): HTMLElement {
    const clone = original.cloneNode(true) as HTMLElement;
    clone.removeAttribute("id");
    for (const element of clone.querySelectorAll("[id]")) element.removeAttribute("id");
    clone.setAttribute("data-slick-index", String(index));
    clone.classList.add("slick-cloned");
    this.#cloneSources.set(clone, original);
    // cloneNode does not preserve every live form control state (notably select).
    const selector = "input, textarea, select";
    const sources = original.querySelectorAll(selector);
    if (!sources.length) return clone;
    const copies = clone.querySelectorAll(selector);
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
      if (this.#destroyed) return;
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
          if (this.#indicator && element === this.#slideTrack) this.#moveIndicator(value);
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
    this.#cancelAnimationFrames();
    this.#motions = [];
    this.#motion = null;
    this.#clearMotionTransitions();
    this.#animating = false;
  }

  #cancelAnimationFrames(): void {
    for (const frame of this.#pendingFrames) window.cancelAnimationFrame(frame);
    this.#pendingFrames.clear();
    this.#elementAnimationQueues.clear();
  }

  #previousDirection: string | null = null;
  #ownsDirection = false;
  #rowStyles = new Map<HTMLElement, string | null>();

  #schedule(callback: () => void, delay: number): void {
    const timer = setTimeout(() => {
      this.#pendingTimeouts.delete(timer);
      if (!this.#destroyed) callback();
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
  #indicator: {
    row: HTMLElement;
    thumb: HTMLElement;
    start: number;
    range: number;
    size: number;
  } | null = null;
  #prevArrow: Element[] = [];
  #nextArrow: Element[] = [];

  #options: EffectiveOptions;
  #baseOptions: EffectiveOptions;
  #createdArrows = new Set<Element>();
  #controlAttributes = new Map<Element, (string | null)[]>();
  #dotContents = new Map<Node, { parent: Node | null; next: Node | null }>();

  #animating = false;
  #autoPlayTimer: ReturnType<typeof setInterval> | null = null;
  #currentSlide = 0;
  #exactPosition = false;
  #direction = 1;
  #listWidth: number | null = null;
  #listHeight: number | null = null;
  #slideCount = 0;
  #slideWidth = 0;
  #swipeLeft: number | null = null;
  #destroyed = false;
  #transformsEnabled = false;
  #gesture: PointerGesture | null = null;

  #instanceUid: number;
  static #instanceCounter = 0;

  constructor(element: Element | string, settings?: Partial<SlickOptions>) {
    const el = requireTarget(element);
    this.#root = el;

    if (instances.has(el) || el.classList.contains("slick-initialized")) {
      throw new Error("Slick: target is already initialized");
    }

    const supplied = mergeOptions({}, settings ?? {}, this.#readDataAttr(el));
    this.#initialSlideExplicit = hasOwnProperty.call(supplied, "initialSlide");
    this.#baseOptions = mergeOptions(Slick.defaults, supplied);
    this.#options = this.#baseOptions;
    this.#computeOptions();
    this.#currentSlide = this.#options.initialSlide;
    this.#instanceUid = ++Slick.#instanceCounter;
    const signal = settings && propertyIsEnumerable.call(settings, "signal")
      ? settings.signal : undefined;
    if (signal?.aborted) {
      this.#rootNodes = [];
      this.#destroyed = true;
      this.#constructing = false;
      return;
    }

    this.#rootNodes = Array.from(el.childNodes);
    this.#originalRootClass = el.getAttribute("class");
    this.#runSetup(() => {
      // Register before building so synchronous callbacks can look up the instance.
      instances.set(el, this);
      if (signal) {
        const abort = () => this.destroy();
        signal.addEventListener("abort", abort, { once: true });
        this.#removeAbortListener = () => signal.removeEventListener("abort", abort);
      }
      const on = settings && propertyIsEnumerable.call(settings, "on")
        ? settings.on : undefined;
      if (on) {
        const subscribe = <K extends SlickEventName>(name: K) => {
          const handler = on[name];
          if (handler) this.on(name, handler);
        };
        for (const name of Object.keys(on) as SlickEventName[]) subscribe(name);
      }
      this.#registerBreakpoints();
      if (this.#baseOptions.reslick) {
        const target = this.#targetBreakpoint();
        if (target !== undefined && this.#isUnslick(target)) {
          // Start suspended: no DOM changes and no init until a breakpoint builds it.
          this.#activeBreakpoint = target;
          this.#enterSuspension();
          return;
        }
      }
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
      if (creation && !this.#destroyRequested && !this.#suspended) {
        this.#initDispatched = true;
        fireEvent(this.#root, "init", { slick: this });
      }
      // Suspend while still in setup: callbacks during the teardown (clone cleanups) defer
      // their calls, which then run against the suspended instance.
      if (this.#destroyRequested && this.#suspendRequested) this.#suspend();
      this.#setupActions = null;
      if (this.#destroyRequested) {
        this.#teardown(false);
        return;
      }
      for (const action of actions) {
        if (this.#destroyed) break;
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

  /** Whether the instance is destroyed or about to be. A pending suspension doesn't count. */
  #ending(): boolean {
    return this.#destroyed || (this.#destroyRequested && !this.#suspendRequested);
  }

  #deferMutation(action: () => void): boolean {
    if (this.#ending()) return true;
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
    const { pauseOnOutOfView } = options;
    options.pauseOnOutOfView = typeof pauseOnOutOfView === "number"
      ? Math.min(1, Math.max(0, pauseOnOutOfView || 0))
      : Boolean(pauseOnOutOfView);
    if (options.pauseOnOutOfView !== this.#options.pauseOnOutOfView) {
      // An observer's thresholds are fixed at construction, including across breakpoint rebuilds.
      this.#intersectionObserver?.disconnect();
      this.#intersectionObserver = null;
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
      rememberAttributes(this.#slideAttributes, slide, SLIDE_ATTRIBUTES);
    }
  }

  #updateDescendantTabOrder(): void {
    const hidden = new Set<Element>();
    if (this.#options.accessibility) {
      const slides = directTrackSlides(this.#slideTrack, '.slick-slide[aria-hidden="true"], .slick-cloned');
      for (const slide of slides) {
        for (const descendant of slide.querySelectorAll(ADA_FOCUSABLE_SELECTOR)) {
          if (hidden.has(descendant)) continue;
          hidden.add(descendant);
          if (!this.#suppressedDescendants.has(descendant)) {
            const suppressed = suppressedTabIndexes.get(descendant);
            if (suppressed) suppressed.count++;
            else suppressedTabIndexes.set(descendant, { value: descendant.getAttribute("tabindex"), count: 1 });
          }
          if (descendant.getAttribute("tabindex") !== "-1") descendant.setAttribute("tabindex", "-1");
        }
      }
    }
    for (const descendant of this.#suppressedDescendants) {
      if (!hidden.has(descendant)) this.#restoreDescendantTabIndex(descendant);
    }
    this.#suppressedDescendants = hidden;
  }

  #restoreDescendantTabIndex(element: Element): void {
    if (!this.#suppressedDescendants.delete(element)) return;
    const suppressed = suppressedTabIndexes.get(element)!;
    if (--suppressed.count === 0) {
      suppressedTabIndexes.delete(element);
      setElementAttribute(element, "tabindex", suppressed.value);
    }
  }

  #updateAncestorTabOrder(): void {
    // Rebuilding a nested carousel can introduce tab stops in a hidden ancestor slide.
    for (let ancestor = this.#root.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const instance = instances.get(ancestor);
      if (instance && instance.#options.accessibility) instance.#updateDescendantTabOrder();
    }
  }

  addSlide(content: SlickDomContent, index?: number | boolean, addBefore?: boolean): this {
    if (this.#ending()) return this;
    if (typeof content === "string" && !isHtml(content)) {
      throw new TypeError("addSlide expects HTML markup or nodes");
    }
    if (this.#deferMutation(() => this.addSlide(content, index, addBefore)) || this.#suspended) return this;
    if (typeof index === "boolean") {
      addBefore = index;
      index = undefined;
    } else if (index !== undefined && (!Number.isInteger(index) || index < 0 || index >= this.#slideCount)) {
      return this;
    }

    const slideTrack = this.#slideTrack;
    if (!slideTrack) return this;
    const nodes = resolveSlickInsertNodes(content);
    if (!nodes.length || nodes.some((node) =>
      !(node instanceof Node) || node.nodeType === Node.DOCUMENT_NODE ||
      node.nodeType === Node.DOCUMENT_TYPE_NODE || node.nodeType === Node.ATTRIBUTE_NODE ||
      node.contains(slideTrack),
    )) return this;
    const target = typeof index === "number" ? this.#slideAt(index) : undefined;
    this.#runSetup(() => {
      this.#unload();
      const fragment = document.createDocumentFragment();
      for (const node of nodes) fragment.appendChild(node);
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
    return this;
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

      // Nobody sees less than a pixel move, but animating it updates the layout on every frame.
      // Apply it before the transition, which stays for a slide that grows during the move.
      const height = list.style.height;
      if (!this.#motionTransitions.has(list) && height.endsWith("px") &&
          Math.abs(targetHeight - parseFloat(height)) < 1) {
        const { transitionDuration, transitionDelay } = getComputedStyle(list);
        // A transition from the page would start here instead of ours.
        if (transitionDuration === "0s" && transitionDelay === "0s") {
          list.style.height = targetHeight + "px";
          void list.offsetWidth;
        }
      }
      this.#setMotionTransition(list, "height");
      list.style.height = targetHeight + "px";
    }
  }

  #animateSlide(targetLeft: number, callback: () => void): void {
    const slideTrack = this.#slideTrack;
    // Start from the latest position, also when it was set just now, as after a loop.
    // Doing this before the height is measured and written updates the style once for both.
    if (this.#transformsEnabled && this.#options.useCSS !== false) void slideTrack?.offsetWidth;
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
          if (this.#indicator) this.#moveIndicator(value);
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
      if (this.#indicator) this.#moveIndicator(targetLeft);
      callback?.();
      return;
    }

    this.#setMotionTransition(slideTrack, this.#transformType ?? "transform");
    if (this.#indicator) {
      this.#setMotionTransition(this.#indicator.thumb, "transform");
      this.#moveIndicator(targetLeft);
    }
    slideTrack.style.transform = transformValue;
    this.#schedule(callback, this.#options.speed);
  }

  #getNavTarget(): Element[] {
    const target = this.#options.asNavFor;
    return target ? resolveElements(target).filter((element) => element !== this.#root) : [];
  }

  #alignWithNavPartner(): void {
    if (this.#initialSlideExplicit) return;
    const settings = this.#activeBreakpoint === null ? undefined : this.#breakpointSettings.get(this.#activeBreakpoint);
    if (settings && settings !== "unslick" && propertyIsEnumerable.call(settings, "initialSlide") &&
        settings.initialSlide !== undefined) return;

    for (const element of this.#getNavTarget()) {
      const partner = instances.get(element);
      if (!partner || partner.#destroyRequested || partner.#destroyed) continue;
      const { infinite, centerMode, slidesToShow } = this.#options;
      const lastIndex = this.#slideCount - (infinite || centerMode ? 1 : Math.max(1, slidesToShow));
      this.#currentSlide = Math.max(0, Math.min(partner.#currentSlide, lastIndex));
      break;
    }
  }

  #asNavFor(index: number, autoplay: boolean): void {
    for (const element of this.#getNavTarget()) {
      const target = instances.get(element);
      if (target) target.#syncNavigation(index, autoplay);
    }
  }

  #syncNavigation(index: number, autoplay: boolean): void {
    if (this.#deferMutation(() => this.#syncNavigation(index, autoplay))) return;
    if (this.#suspended) {
      // Follow the partner, so the carousel resumes at its slide. A first build aligns
      // with the partner on its own, as a new carousel does.
      if (this.#initDispatched) this.#currentSlide = index;
      return;
    }
    if (this.#animating && this.#options.waitForAnimate) return;
    this.#slideHandler(index, true, false, autoplay);
    if (!this.#destroyed && this.#slideCount <= this.#options.slidesToShow && index < this.#slideCount) {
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
    if (!this.#destroyed && !this.#suspended && !this.#manuallyPaused && this.#options.autoplay &&
        this.#slideCount > this.#options.slidesToShow) {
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
    const hidden = this.#options.pauseOnOutOfView !== false
      ? this.#outOfView || this.#root.ownerDocument.hidden
      : this.#pageHidden;
    if (!this.#manuallyPaused && !hidden && !this.#gesture &&
        !(this.#options.pauseOnFocus && this.#focussed) &&
        !(this.#options.pauseOnHover && this.#listHovered) &&
        !(this.#options.pauseOnDotsHover && this.#dotsHovered)) {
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
      this.#slideHandler(slideTo, false, false, true);
    }
  }

  #buildControls(): void {
    const { scrollIndicator, vertical, fade, scrollIndicatorPosition, scrollIndicatorWidth } = this.#options;
    if (scrollIndicator && !vertical && !fade && this.scrollable && this.#list) {
      const row = document.createElement("div");
      row.className = "slick-indicator";
      row.style.width = scrollIndicatorWidth ?? "100%";
      const bar = document.createElement("div");
      bar.className = "slick-indicator-bar";
      bar.setAttribute("aria-hidden", "true");
      const thumb = document.createElement("span");
      thumb.className = "slick-indicator-thumb";
      if (this.#options.infinite) thumb.classList.add("slick-indicator-loop");
      bar.append(thumb);
      row.append(bar);
      this.#indicator = { row, thumb, start: 0, range: 0, size: 1 };
      const above = scrollIndicatorPosition === "above";
      this.#root.classList.add(above ? "slick-indicator-above" : "slick-indicator-below");
      if (above) this.#list.before(row);
      else this.#list.after(row);
    }
    this.#buildArrows();
    this.#buildDots();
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

      if (this.scrollable) {
        removeClassName(prevArrowElements, "slick-hidden");
        setAttributesOnElements(prevArrowElements, { "aria-hidden": null, tabindex: null });
        removeClassName(nextArrowElements, "slick-hidden");
        setAttributesOnElements(nextArrowElements, { "aria-hidden": null, tabindex: null });

        const target = this.#options.appendArrows;
        const appendArrowsTarget = (target ? resolveElements(target)[0] : undefined) ?? this.#root;

        // Only group a pair we own. Existing elements and external containers
        // retain their location across refreshes and responsive rebuilds.
        const layout = this.#options.scrollIndicatorArrows;
        if (this.#indicator && layout !== "regular" && prevIsMarkup && nextIsMarkup &&
            appendArrowsTarget === this.#root) {
          const row = this.#indicator.row;
          if (layout === "start") row.prepend(...prevArrowElements, ...nextArrowElements);
          else if (layout === "around") {
            row.prepend(...prevArrowElements);
            row.append(...nextArrowElements);
          } else row.append(...prevArrowElements, ...nextArrowElements);
        } else {
          if (prevIsMarkup) appendArrowsTarget.prepend(...prevArrowElements);
          if (nextIsMarkup) appendArrowsTarget.append(...nextArrowElements);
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
    rememberAttributes(this.#controlAttributes, element, CONTROL_ATTRIBUTES);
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
    if (this.#indicator) {
      this.#indicator.row.remove();
      this.#indicator = null;
      this.#root.classList.remove("slick-indicator-above", "slick-indicator-below");
    }
    this.#dots?.remove();
    this.#dots = null;
    this.#prevArrow = [];
    this.#nextArrow = [];
  }

  #buildDots(): void {
    if (
      this.#options.dots === true &&
      this.scrollable
    ) {
      const slider = this.#root;
      slider.classList.add("slick-dotted");

      const dot = document.createElement("ul");
      dot.className = this.#options.dotsClass;
      this.#dots = dot;
      const lastDot = this.#getDotCount();
      for (let i = 0; i <= lastDot; i += 1) {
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

  #buildOut(rebuilding: boolean, align: boolean, snap = false): void {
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
      // Resume on a slide the new slidesToScroll can reach, as a breakpoint rebuild does.
      if (snap) this.#currentSlide = this.#checkNavigable(this.#currentSlide);
    }
    if (align) this.#alignWithNavPartner();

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
    list.tabIndex = -1;
    slider.insertBefore(list, slideTrack);
    list.appendChild(slideTrack);
    slideTrack.style.opacity = "0";

    this.#setupInfinite();
    if (this.#destroyRequested) return;
    this.#buildControls();
    if (this.#destroyRequested) return;
    if (this.#options.accessibility) this.#initADA();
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

  #checkResponsive(initial = false): boolean {
    let breakpoint: number | null | undefined;
    let suspending = false;
    this.#runSetup(() => {
      if (this.#suspended) {
        if (this.#resumeIfNeeded()) breakpoint = this.#activeBreakpoint;
        return;
      }
      if (!this.#updateBreakpoint(initial)) return;
      breakpoint = this.#activeBreakpoint;
      suspending = this.#suspendRequested;
      if (!this.#destroyRequested) this.#rebuild(initial, initial);
    });
    // A suspension reports its breakpoint in the unslick event. A call deferred during the
    // change may have moved to another breakpoint and reported that one already.
    if (!initial && breakpoint !== undefined && !suspending && breakpoint === this.#activeBreakpoint) {
      fireEvent(this.#root, "breakpoint", { slick: this, breakpoint });
    }
    return breakpoint !== undefined;
  }

  /** The breakpoint for the current size, or `undefined` while a measured root is hidden. */
  #targetBreakpoint(): number | null | undefined {
    const respondTo = this.#baseOptions.respondTo;
    if (respondTo === "window" && !this.#breakpoints.length) return null;
    const windowWidth = window.innerWidth;
    const sliderWidth = respondTo === "window" ? windowWidth
      : typeof ResizeObserver === "undefined" ? getContentWidth(this.#root) : this.#rootWidth();
    if (respondTo !== "window" && sliderWidth === 0 && typeof ResizeObserver !== "undefined") return undefined;
    const width = respondTo === "slider" ? sliderWidth
      : respondTo === "min" ? Math.min(windowWidth, sliderWidth) : windowWidth;
    let target: number | null = null;
    for (const breakpoint of this.#breakpoints) {
      if (this.#baseOptions.mobileFirst ? width > breakpoint : width < breakpoint) target = breakpoint;
    }
    return target;
  }

  #isUnslick(breakpoint: number | null): boolean {
    return breakpoint !== null && this.#breakpointSettings.get(breakpoint) === "unslick";
  }

  /**
   * Move to the breakpoint for the current size. `recheck` also handles a new `responsive`
   * list that turns the active breakpoint into `"unslick"`.
   */
  #updateBreakpoint(initial = false, recheck = false): boolean {
    const target = this.#targetBreakpoint();
    if (target === undefined) return false;
    if (target === this.#activeBreakpoint && !(recheck && this.#isUnslick(target))) return false;

    this.#activeBreakpoint = target;
    if (this.#isUnslick(target)) {
      const reslick = this.#baseOptions.reslick;
      fireEvent(this.#root, "unslick", { slick: this, breakpoint: target });
      // A destroy() from an unslick listener stays final.
      if (!this.#destroyRequested) this.#suspendRequested = reslick;
      this.#destroyRequested = true;
      return true;
    }
    this.#computeOptions();
    if (initial) this.#currentSlide = this.#options.initialSlide;
    return true;
  }

  /**
   * While suspended, build again once the active breakpoint is no longer `"unslick"`.
   * Returns whether the breakpoint changed and the carousel was built.
   */
  #resumeIfNeeded(): boolean {
    const target = this.#targetBreakpoint();
    if (target === undefined) return false;
    const changed = target !== this.#activeBreakpoint;
    this.#activeBreakpoint = target;
    // Moving between two "unslick" ranges keeps the carousel suspended.
    if (this.#isUnslick(target)) return false;
    this.#computeOptions();
    if (!this.#initDispatched) this.#currentSlide = this.#options.initialSlide;
    this.#activate();
    return changed && !this.#suspended;
  }

  /** Release the build and restore the DOM, but keep the instance and its breakpoint watching. */
  #suspend(): void {
    this.#intersectionObserver?.disconnect();
    this.#intersectionObserver = null;
    this.#focussed = false;
    // Keep the request flags during teardown: clone cleanups must not navigate the old build.
    this.#teardown(true);
    this.#resetBuildState();
    // A destroy() from a callback during the teardown is final.
    if (!this.#suspendRequested) return;
    this.#suspendRequested = false;
    this.#destroyRequested = false;
    this.#enterSuspension();
  }

  #enterSuspension(): void {
    this.#suspended = true;
    this.#outOfView = false;
    // Without a build, the base options apply, as for an "unslick" breakpoint.
    this.#computeOptions();
    this.#initializeInstanceEvents();
    this.#observeRootResize();
    // Our own DOM change can resize the root. Treat that size as seen, so a layout
    // that depends on the content can't make the carousel rebuild and unslick again.
    if (typeof ResizeObserver !== "undefined") this.#layoutWidth = this.#rootWidth();
  }

  /** Build a suspended carousel. The first build fires `init`, later ones `reInit`. */
  #activate(): void {
    const first = !this.#initDispatched;
    this.#suspended = false;
    // The build decides again whether the root needs observing.
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    this.#rootNodes = Array.from(this.#root.childNodes);
    this.#originalRootClass = this.#root.getAttribute("class");
    this.#init(false, first, !first);
    if (this.#destroyRequested) return;
    this.#initDispatched = true;
    fireEvent(this.#root, first ? "init" : "reInit", { slick: this });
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

  #checkNavigable(index: number, navigables = this.#getNavigableIndexes()): number {
    let prevNavigable = 0;
    if (index > navigables[navigables.length - 1]) {
      index = navigables[navigables.length - 1];
    } else {
      for (const navigable of navigables) {
        if (index < navigable) {
          index = prevNavigable;
          break;
        }
        prevNavigable = navigable;
      }
    }
    return index;
  }

  #clickHandler(event: MouseEvent): void {
    if (!this.#suppressClick || !this.#ownsEvent(event) || event.detail === 0) return;
    this.#suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  destroy(): void {
    if (bridgeUnslickRequests.delete(this)) {
      // The legacy command emits before teardown and defers until setup has unwound.
      if (this.#deferMutation(() => destroyWithUnslickEvent(this))) return;
      fireEvent(this.#root, "unslick", { slick: this, breakpoint: null });
    }
    // A manual destroy is final, even during an unslick that would suspend.
    this.#suspendRequested = false;
    if (this.#setupActions) {
      this.#destroyRequested = true;
      return;
    }
    this.#teardown(false);
  }

  #teardown(refresh: boolean, rollback = false): void {
    if (this.#destroyed) return;
    if (!refresh) {
      this.#destroyed = true;
      this.#removeAbortListener?.();
      this.#removeAbortListener = undefined;
      this.#instanceEvents?.abort();
      this.#instanceEvents = null;
      for (const controller of this.#pendingLazyRequests.values()) controller.abort();
      this.#pendingLazyRequests.clear();
    }
    this.#unload(false);
    this.#cancelAnimations();
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    if (this.#resizeFrame !== null) window.cancelAnimationFrame(this.#resizeFrame);
    this.#resizeFrame = null;
    this.#forceResize = false;
    if (!refresh) {
      this.#intersectionObserver?.disconnect();
      this.#intersectionObserver = null;
    }
    // A suspended carousel already restored its DOM.
    if (!this.#suspended) this.#restoreDom(rollback);

    if (!refresh) {
      const root = this.#root;
      if (instances.get(root) === this) instances.delete(root);
      this.#suspended = false;
      this.#rootNodes = [];
      this.#filter = null;
      if (!rollback) fireEvent(root, "destroy", { slick: this });
      for (const { unsubscribe } of this.#eventSubscriptions) unsubscribe();
    }
  }

  #restoreDom(rollback: boolean): void {
    for (const slide of this.#allSlides) this.#restoreSlide(slide, rollback);
    for (const element of this.#suppressedDescendants) this.#restoreDescendantTabIndex(element);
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
    this.#updateAncestorTabOrder();
    this.#shortCenterAdaptiveHeight = false;
    this.#allSlides = [];

    this.#slideAttributes = new WeakMap();
    this.#restoreDirection();
    removeClassName([this.#root], "slick-slider", "slick-initialized", "slick-dotted", "slick-vertical", "slick-loading");
    if (rollback || !this.#root.classList.length) {
      setElementAttribute(this.#root, "class", this.#originalRootClass);
    } else if (this.#originalRootClass?.split(/\s+/).includes("slick-loading")) {
      this.#root.classList.add("slick-loading");
    }
  }

  #restoreSlide(slide: HTMLElement, rollback = false): void {
    const attributes = this.#slideAttributes.get(slide);
    if (!attributes) return;
    removeClassName([slide], "slick-slide", "slick-active", "slick-center", "slick-visible", "slick-current");
    for (const [i, name] of SLIDE_ATTRIBUTES.entries()) {
      const value = attributes[i];
      if (name === "class" && !rollback && slide.classList.length) continue;
      if (getElementAttribute(slide, name) !== value) setElementAttribute(slide, name, value);
    }
    for (const descendant of slide.querySelectorAll(ADA_FOCUSABLE_SELECTOR)) {
      this.#restoreDescendantTabIndex(descendant);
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

  filterSlides(filter: SlickFilter): this {
    if (this.#deferMutation(() => this.filterSlides(filter)) || filter == null || this.#suspended) return this;
    let selection: string | SlickFilterCallback | Set<Element>;
    if (typeof filter === "string") {
      try {
        this.#root.matches(filter);
      } catch (error) {
        if (error instanceof this.#root.ownerDocument.defaultView!.DOMException &&
            error.name === "SyntaxError") return this;
        throw error;
      }
      selection = filter;
    } else if (typeof filter === "function") {
      selection = filter;
    } else {
      if (typeof filter.length !== "number") return this;
      const elements = Array.from(filter);
      if (elements.some((element) => !(element instanceof Element))) return this;
      // Grid sections are rebuilt. Track node selections by the cells they contain.
      selection = new Set(elements.flatMap((element) => this.#rowContents.get(element) ?? [element]));
    }
    this.#runSetup(() => {
      this.#filter = selection;
      this.#unload();
      this.#applyFilter();
      this.#reinit();
    });
    return this;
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

  #lastNavigableIndex(): number {
    return this.#options.centerMode
      ? this.#slideCount - this.#options.slidesToScroll
      : this.#getDotCount() * this.#options.slidesToScroll;
  }

  #getLeft(slideIndex: number): number {
    const slidesToShow = this.#effectiveSlidesToShow();
    // Element selection can change the current slide even when the whole track fits.
    if (this.#exactPosition && this.#slideCount <= slidesToShow) slideIndex = 0;
    let targetLeft: number,
      verticalHeight: number,
      verticalOffset = 0,
      coef: number;

    this.#slideOffset = 0;
    // Measuring forces a layout, so skip it when only the width matters.
    verticalHeight = this.#options.vertical ? getOuterHeight(this.#slides[0], true) : 0;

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
      if (!this.#exactPosition && this.#slideCount % this.#options.slidesToScroll !== 0) {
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
      const { centerMode, infinite, rtl } = this.#options;
      const leadingClones = infinite && this.#slideCount > slidesToShow ? slidesToShow + Number(centerMode) : 0;
      const slide = trackSlides[slideIndex + leadingClones];
      const width = getOuterWidth(slide);
      const trackWidth = rtl ? getContentWidth(this.#slideTrack) : 0;
      targetLeft = slide ? -this.#horizontalSlideOffset(slide, width, trackWidth) : 0;
      if (centerMode) targetLeft += (getContentWidth(this.#list) - width) / 2;
    }

    return targetLeft;
  }

  // mutable property used by getLeft
  #slideOffset = 0;

  #horizontalSlideOffset(slide: HTMLElement, width: number, trackWidth: number): number {
    // offsetLeft is measured from the border edge, so use the border-box width in RTL.
    return this.#options.rtl ? trackWidth - slide.offsetLeft - width : slide.offsetLeft;
  }

  getOption<K extends keyof SlickOptions>(option: K): EffectiveOptions[K] {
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


  #getSlideCount(): number {
    const { swipeToSlide, centerMode, vertical, rtl, slidesToScroll } = this.#options;
    if (!swipeToSlide) return slidesToScroll;

    const listSize = vertical ? this.#listHeight : this.#listWidth;
    const centerOffset = centerMode ? Math.floor((listSize ?? 0) / 2) : 0;
    const swipeTarget = -(this.#swipeLeft ?? 0) + centerOffset;
    const trackWidth = !vertical && rtl ? getContentWidth(this.#slideTrack) : 0;
    const swipedSlide = directTrackSlides(this.#slideTrack, ".slick-slide").find(slide => {
      const size = vertical ? getOuterHeight(slide) : getOuterWidth(slide);
      const start = vertical ? slide.offsetTop : this.#horizontalSlideOffset(slide, size, trackWidth);
      return swipeTarget < start + size * (centerMode ? 1 : 1.5);
    });
    const index = Number.parseInt(swipedSlide?.getAttribute("data-slick-index") ?? "", 10);
    return Math.abs(index - this.#currentSlide) || 1;
  }

  goTo(target: number | Element, dontAnimate?: boolean): this {
    if (this.#deferMutation(() => this.goTo(target, dontAnimate)) || this.#suspended) return this;
    if (typeof target === "number") {
      if (Number.isFinite(target)) this.#goToIndex(parseInt(String(target), 10), dontAnimate);
      return this;
    }

    const track = this.#slideTrack;
    if (!(target instanceof Element) || !target.isConnected || target === track ||
        !track?.contains(target) || owningCarousel(target) !== this) return this;
    let slide = target;
    while (slide.parentElement && slide.parentElement !== track) slide = slide.parentElement;
    if (slide instanceof HTMLElement) {
      const index = this.#slides.indexOf(this.getOriginalSlide(slide));
      if (index !== -1) this.#slideHandler(index, false, dontAnimate, false, true);
    }
    return this;
  }

  #init(creation = false, align = creation, snap = false): void {
    this.#root.classList.add("slick-initialized");
    this.#buildRows();
    this.#buildOut(!creation, align, snap);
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
    const build = this.#buildEvents;
    if (creation) this.#checkResponsive(true);
    if (this.#destroyRequested) return;
    if (build === this.#buildEvents) this.#initializeFocusEvents();
    this.#updateAncestorTabOrder();
    this.#observeRootResize();
    this.#observeVisibility();
    this.#autoPlay();
  }

  #initADA(): void {
    const dots = this.#dots;
    const dotItems = directDotItems(dots);
    const navigables = this.#getNavigableIndexes();
    const descriptions = new Map<HTMLElement, string>();
    const panelIds = this.#slides.map((slide, i) =>
      this.#authoredSlideAttribute(slide, "id") || `slick-slide-${this.#instanceUid}-${i}`,
    );

    dots?.setAttribute("role", "tablist");
    for (const [i, dotItem] of dotItems.entries()) {
      dotItem.setAttribute("role", "presentation");
      const button = dotItem.querySelector("button");
      const index = this.#checkNavigable(i * this.#options.slidesToScroll, navigables);
      const slide = this.#slides[index];
      if (!button || !slide) continue;

      const id = `slick-slide-control-${this.#instanceUid}-${i}`;
      this.#rememberControl(button);
      setElementAttributes(button, {
        role: "tab",
        id,
        "aria-controls": panelIds[index],
        "aria-label": `${i + 1} / ${dotItems.length}`,
      });
      if (!descriptions.has(slide)) descriptions.set(slide, id);
    }

    for (const [i, slide] of this.#slides.entries()) {
      setElementAttributes(slide, {
        role: dots ? "tabpanel" : this.#authoredSlideAttribute(slide, "role"),
        id: dots ? panelIds[i] : this.#authoredSlideAttribute(slide, "id"),
        "aria-describedby": descriptions.get(slide) ?? this.#authoredSlideAttribute(slide, "aria-describedby"),
      });
    }
  }

  #authoredSlideAttribute(slide: HTMLElement, name: typeof SLIDE_ATTRIBUTES[number]): string | null {
    return this.#slideAttributes.get(slide)?.[SLIDE_ATTRIBUTES.indexOf(name)] ?? null;
  }

  #initializeInstanceEvents(): void {
    if (this.#instanceEvents) return;
    this.#instanceEvents = new AbortController();
    const { signal } = this.#instanceEvents;
    this.#windowWidth = window.innerWidth;
    document.addEventListener("visibilitychange", () => this.#visibility(), { signal });
    window.addEventListener("orientationchange", () => this.#scheduleResize(true), { signal });
    window.addEventListener("resize", () => this.#scheduleResize(), { signal });
    const setPosition = () => this.#position();
    window.addEventListener("load", setPosition, { signal });
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", setPosition, { signal, once: true });
    }
  }

  #observeRootResize(): void {
    if (!this.#options.observeResize || this.#resizeObserver || typeof ResizeObserver === "undefined") return;
    // Without a build, only breakpoints measured on the root need its size.
    if (this.#suspended && this.#baseOptions.respondTo === "window") return;
    let matched: { observed: number; layout: number } | null = null;
    this.#resizeObserver = new ResizeObserver(([entry], observer) => {
      if (this.#resizeObserver !== observer) return;
      // Remember a hidden state even when the element is revealed before our frame.
      const observedWidth = entry.contentRect.width;
      if (observedWidth === 0) this.#layoutWidth = 0;
      const sameWindow = window.innerWidth === this.#windowWidth;
      // An animated height reports every frame. Measure only when a width changed. The observed
      // width leaves out a scrollbar, so it says enough only without one, and without borders.
      const { offsetWidth, clientWidth } = this.#root as HTMLElement;
      const bare = offsetWidth === clientWidth;
      if (sameWindow && bare && observedWidth === matched?.observed && this.#layoutWidth === matched.layout) return;
      // The first callback usually reports the size that was just used.
      const width = this.#rootWidth();
      const same = width > 0 && width === this.#layoutWidth;
      matched = same && bare ? { observed: observedWidth, layout: width } : null;
      if (same && sameWindow) return;
      this.#scheduleResize();
    });
    this.#resizeObserver.observe(this.#root);
  }

  #observeVisibility(): void {
    const setting = this.#options.pauseOnOutOfView;
    if (setting === false) {
      this.#outOfView = false;
    } else if (!this.#intersectionObserver && typeof IntersectionObserver !== "undefined") {
      const threshold = setting === true ? 0 : setting;
      this.#outOfView = true;
      this.#intersectionObserver = new IntersectionObserver((entries, observer) => {
        if (this.#intersectionObserver !== observer) return;
        const entry = entries[entries.length - 1];
        // Use the browser's stored cutoff, with a small tolerance: at exactly the threshold
        // some engines (WebKit) report a ratio a hair below it because of sub-pixel layout.
        this.#outOfView =
          !entry.isIntersecting || entry.intersectionRatio + 0.001 < observer.thresholds[0];
      }, { threshold });
      this.#intersectionObserver.observe(this.#root);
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
    const click = ({ currentTarget }: Event) => {
      const item = currentTarget as HTMLElement;
      this.#goToIndex(elementSiblingIndex(item) * this.#options.slidesToScroll);
      (item.firstElementChild as HTMLElement | null)?.focus?.({ preventScroll: true });
    };
    const enter = () => { this.#dotsHovered = true; };
    const leave = () => {
      this.#dotsHovered = false;
      if (this.#options.pauseOnDotsHover) this.#autoPlay();
    };
    for (const item of directDotItems(dots)) {
      if (this.#options.pauseOnOutOfView !== false && item.matches(":hover")) this.#dotsHovered = true;
      item.addEventListener("click", click, { signal });
      item.addEventListener("mouseenter", enter, { signal });
      item.addEventListener("mouseleave", leave, { signal });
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

    if (this.#options.pauseOnOutOfView !== false) this.#listHovered = list.matches(":hover");
    list.addEventListener("mouseenter", () => { this.#listHovered = true; }, { signal });
    list.addEventListener("mouseleave", () => {
      this.#listHovered = false;
      if (this.#options.pauseOnHover) this.#autoPlay();
    }, { signal });
    const touchAction = list.style.getPropertyValue("touch-action");
    const touchActionPriority = list.style.getPropertyPriority("touch-action");
    // Leave the browser only the axis Slick does not swipe on. The swipe axis comes from
    // verticalSwiping, not from the layout: a vertical layout swipes horizontally by default.
    list.style.setProperty("touch-action", this.#options.verticalSwiping ? "pan-x" : "pan-y");
    signal.addEventListener("abort", () => {
      this.#cancelGesture();
      this.#suppressClick = false;
      list.style.setProperty("touch-action", touchAction, touchActionPriority);
    }, { once: true });
    list.addEventListener("pointerdown", (event) => this.#swipeStart(event), { signal });
    list.addEventListener("pointermove", (event) => this.#swipeMove(event), { signal });
    list.addEventListener("pointerup", (event) => this.#swipeEnd(event), { signal });
    const cancel = (event: PointerEvent) => {
      if (event.pointerId === this.#gesture?.id) this.#cancelGesture();
    };
    list.addEventListener("pointercancel", cancel, { signal });
    list.addEventListener("lostpointercapture", cancel, { signal });
    list.addEventListener("click", (event) => this.#clickHandler(event), { capture: true, signal });
    if (this.#options.accessibility) {
      list.addEventListener("keydown", (event) => this.#keyHandler(event), { signal });
    }
    track.addEventListener("click", (event) => {
      if (this.#options.focusOnSelect) this.#selectHandler(event);
    }, { signal });
    track.addEventListener("dragstart", (event) => {
      if (!this.#ownsEvent(event)) return;
      const draggable = closestMatchingElement(event.target, '[draggable="true"]');
      if (!draggable || !track.contains(draggable)) event.preventDefault();
    }, { signal });
  }

  #initializeFocusEvents(): void {
    const signal = this.#buildEvents?.signal;
    if (!signal) return;
    if (this.#options.pauseOnOutOfView !== false) {
      this.#focussed = this.#root.contains(this.#root.ownerDocument.activeElement);
    }
    // Focus and blur do not bubble. Focusin and focusout reach the root.
    this.#root.addEventListener("focusin", (event) => this.#focusHandlerIn(event), { signal });
    this.#root.addEventListener("focusout", () => this.#focusHandlerOut(), { signal });
  }

  /** The arrows and dots that stay hidden until the carousel is positioned. */
  #loadingControls(): HTMLElement[] {
    if (this.#slideCount <= this.#options.slidesToShow) return [];
    const controls = this.#options.arrows === true ? this.#prevArrow.concat(this.#nextArrow) : [];
    if (this.#options.dots === true && this.#dots) controls.push(this.#dots);
    return controls as HTMLElement[];
  }

  #ownsEvent(event: Event): boolean {
    return owningCarousel(event.target) === this;
  }

  #keyHandler(event: KeyboardEvent): void {
    if (!this.#options.accessibility || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const owner = owningCarousel(event.target);
    if (owner && owner !== this) return;

    if (closestMatchingElement(event.target, "input, textarea, select") ||
        closestMatchingElement(event.target, "[contenteditable]")?.isContentEditable) return;

    const forward = (event.key === "ArrowRight") !== this.#options.rtl;
    this.#goToRelative(forward ? "next" : "previous");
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
        fireEvent(this.#root, "lazyLoaded", { slick: this, image, source });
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
        fireEvent(this.#root, "lazyLoadError", { slick: this, image, source });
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
    // Check every time: callbacks and slide changes can add lazy images.
    if (!root.querySelector("img[data-lazy]")) return;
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
    else fireEvent(this.#root, "allImagesLoaded", { slick: this });
  }

  #loadSlider(): void {
    const slideTrack = this.#slideTrack;
    const slider = this.#root;

    this.#position(true);
    if (this.#destroyRequested) return;
    if (slideTrack) {
      slideTrack.style.opacity = "1";
    }
    slider?.classList.remove("slick-loading");
    // Finish reading before writing: every switch between them updates the style again.
    const controls = this.#loadingControls().map((element) =>
      [element, element.style.display, getComputedStyle(element).display === "none"] as const);
    // Showing one control can change another, by a script or a sibling selector.
    for (const [element, display, hidden] of controls) {
      const current = element.style.display;
      if (hidden && current === display || current && getComputedStyle(element).display === "none") {
        element.style.display = "";
      }
    }
  }

  next(): this {
    if (this.#deferMutation(() => this.next()) || this.#suspended) return this;
    this.#goToRelative("next");
    return this;
  }

  pause(): this {
    if (this.#deferMutation(() => this.pause())) return this;
    this.#autoPlayClear();
    this.#manuallyPaused = true;
    return this;
  }

  play(): this {
    if (this.#deferMutation(() => this.play())) return this;
    this.#baseOptions = mergeOptions(this.#baseOptions, { autoplay: true });
    this.#computeOptions();
    this.#manuallyPaused = false;
    if (this.#options.pauseOnOutOfView === false) {
      this.#focussed = false;
      this.#pageHidden = false;
      this.#listHovered = false;
      this.#dotsHovered = false;
    }
    this.#autoPlay();
    return this;
  }

  #startMotion(index: number, autoplay: boolean): SlideMotion {
    const motion = { index, autoplay, done: false, settled: false };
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
        fireEvent(this.#root, "afterChange", { slick: this, currentSlide: completed.index });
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
    if (this.#options.accessibility && this.#options.focusOnChange &&
        (!motion.autoplay || this.#root.contains(this.#root.ownerDocument.activeElement))) {
      this.#focusSlideOrList(this.#slideAt(this.#currentSlide));
    }
  }

  prev(): this {
    if (this.#deferMutation(() => this.prev()) || this.#suspended) return this;
    this.#goToRelative("previous");
    return this;
  }

  refresh(): this {
    if (this.#deferMutation(() => this.refresh()) || this.#suspended) return this;
    this.#runSetup(() => {
      this.#updateBreakpoint(true);
      if (!this.#destroyRequested) this.#rebuild();
    });
    return this;
  }

  #rebuild(initializing?: boolean, align = false): void {
    const doc = this.#root.ownerDocument;
    const focused = doc.activeElement;
    const restoreFocus = this.#options.pauseOnOutOfView !== false && this.#options.pauseOnFocus &&
      focused instanceof HTMLElement && this.#root.contains(focused);
    this.#teardown(true);
    this.#resetBuildState();
    if (this.#destroyRequested) return;
    this.#init(false, align);

    if (!initializing && !this.#destroyRequested) {
      this.#goToIndex(this.#currentSlide, false);
    }
    if (restoreFocus && !this.#destroyRequested && doc.activeElement === doc.body) {
      const target = this.#root.contains(focused) && !focused.closest('[aria-hidden="true"]')
        ? focused : undefined;
      this.#focusSlideOrList(target);
      this.#focussed = this.#root.contains(doc.activeElement);
    }
  }

  #resetBuildState(): void {
    this.#rootNodes = Array.from(this.#root.childNodes);
    this.#direction = 1;
    this.#listWidth = null;
    this.#listHeight = null;
    this.#slideCount = 0;
    this.#exactPosition = false;
    this.#slideWidth = 0;
    this.#slideTrack = null;
    this.#slides = [];
    this.#slideOffset = 0;
    this.#swipeLeft = null;
    this.#list = null;
    this.#transformsEnabled = false;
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
    this.#buildControls();
    if (this.#destroyRequested) return;
    this.#updateArrows();
    if (this.#options.accessibility) this.#initADA();
    this.#updateDots();
    this.#initializeControlEvents();
    this.#initializeBuildEvents();
    this.#setSlideClasses(this.#currentSlide);
    this.#updateAncestorTabOrder();
    this.#position();
    if (this.#destroyRequested) return;
    this.#initializeFocusEvents();
    this.#autoPlay();
    fireEvent(this.#root, "reInit", { slick: this });
  }

  #rootWidth(): number {
    return this.#root.getClientRects().length ? getContentWidth(this.#root) : 0;
  }

  #scheduleResize(force = false): void {
    if (this.#destroyed || this.#destroyRequested) return;
    this.#forceResize ||= force;
    if (this.#resizeFrame !== null) return;
    this.#resizeFrame = window.requestAnimationFrame(() => {
      this.#resizeFrame = null;
      const windowWidth = window.innerWidth;
      const viewportChanged = this.#forceResize || this.#windowWidth !== windowWidth;
      this.#forceResize = false;
      this.#windowWidth = windowWidth;
      const width = typeof ResizeObserver === "undefined" ? undefined : this.#rootWidth();
      if (width === 0) {
        this.#layoutWidth = 0;
        if (viewportChanged) this.#checkResponsive();
        return;
      }
      if (!viewportChanged && (!this.#resizeObserver || width === this.#layoutWidth)) return;
      // A breakpoint rebuild already positions the new track with the new options.
      if (this.#checkResponsive()) return;
      if (!this.#suspended) this.#position();
      else if (width !== undefined) this.#layoutWidth = width;
    });
  }

  removeSlide(index: number | boolean, removeBefore?: boolean, removeAll?: boolean): this {
    if (this.#destroyed) return this;
    if (this.#deferMutation(() => this.removeSlide(index, removeBefore, removeAll)) || this.#suspended) return this;
    if (typeof index === "boolean") {
      removeBefore = index;
      index = removeBefore === true ? 0 : this.#slideCount - 1;
    } else if (Number.isInteger(index)) {
      index = removeBefore === true ? --index : index;
    } else {
      return this;
    }
    if (this.#slideCount < 1 || index < 0 || index > this.#slideCount - 1)
      return this;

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
    return this;
  }

  // Measure only during positioning. The track includes loop copies and, for
  // variable widths, a synthetic width that says nothing about the content.
  #sizeIndicator(): void {
    const indicator = this.#indicator!;
    const { centerMode, infinite, slidesToShow, variableWidth, rtl } = this.#options;
    const viewport = centerMode ? this.#list!.clientWidth : this.#listWidth!;
    let span = this.#slideWidth * this.#slideCount;
    let start = (infinite ? slidesToShow + Number(centerMode) : 0) * this.#slideWidth;
    if (centerMode) start -= Math.floor(slidesToShow / 2) * this.#slideWidth;
    let range = (this.#slideCount - (centerMode ? 1 : slidesToShow)) * this.#slideWidth;

    if (variableWidth) {
      const first = this.#slides[0];
      const last = this.#slides[this.#slideCount - 1];
      const trackWidth = rtl ? getContentWidth(this.#slideTrack) : 0;
      const offset = (slide: HTMLElement) =>
        this.#horizontalSlideOffset(slide, getOuterWidth(slide), trackWidth);
      start = offset(first);
      span = infinite
        ? offset(last.nextElementSibling as HTMLElement) - start
        : offset(last) - start + getOuterWidth(last, true);
      if (centerMode) start -= (this.#listWidth! - getOuterWidth(first)) / 2;
      if (!infinite) {
        const stop = this.#slides[this.#lastNavigableIndex()] ?? last;
        range = offset(stop) - start;
        if (centerMode) range -= (this.#listWidth! - getOuterWidth(stop)) / 2;
      }
    }

    indicator.start = start;
    indicator.range = infinite ? span : range;
    const hidden = span <= viewport || viewport <= 0 || indicator.range <= 0;
    if (hidden !== indicator.row.hidden) {
      indicator.row.hidden = hidden;
      this.#root.classList.toggle(this.#options.scrollIndicatorPosition === "above"
        ? "slick-indicator-above" : "slick-indicator-below", !hidden);
    }
    if (hidden) return;
    const size = Math.max(0.08, viewport / span);
    if (size !== indicator.size) {
      indicator.size = size;
      indicator.thumb.style.width = size * 100 + "%";
      if (infinite) indicator.thumb.style.setProperty("--slick-indicator-period", 100 / size + "%");
    }
  }

  // Keep the unwrapped destination during transitions. The two clipped copies
  // cross the seam, then settleMotion resets the thumb along with the track.
  #moveIndicator(position: number): void {
    const { thumb, start, range, size } = this.#indicator!;
    if (range <= 0) return;
    const direction = this.#options.rtl ? -1 : 1;
    let offset = (-position * direction - start) / range;
    if (!this.#options.infinite) offset = Math.max(0, Math.min(1, offset)) * (1 - size);
    thumb.style.transform = `translateX(${direction * offset * 100 / size}%)`;
  }

  #setCSS(position: number): void {
    const slideTrack = this.#slideTrack;
    if (!slideTrack || !this.#positionProp) return;

    let x: string, y: string;
    if (this.#options.rtl === true) position = -position;
    this.#transformPosition = position;
    if (this.#indicator) this.#moveIndicator(position);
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

    const { vertical, verticalSwiping } = this.#options;
    const firstSlideOuterHeight = vertical ? getOuterHeight(firstSlide, true) : 0;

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
    if (vertical || verticalSwiping) this.#listHeight = getContentHeight(list);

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

    if (this.#options.variableWidth === false) {
      const width = this.#slideWidth - getHorizontalEdges(firstSlide) + "px";
      for (const slide of trackSlides) slide.style.width = width;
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

  setOption<K extends keyof SlickOptions>(option: K, value: SlickOptions[K]): this;
  setOption(options: Partial<Omit<SlickOptions, "on" | "signal">>): this;
  setOption(option: keyof SlickOptions | Partial<SlickOptions>, value?: SlickOptions[keyof SlickOptions]): this {
    if (this.#ending()) return this;
    const source = typeof option === "string" ? { [option]: value } : option;
    if (!source || typeof source !== "object") return this;
    if (hasOwnProperty.call(source, "on") || hasOwnProperty.call(source, "signal")) {
      throw new TypeError("Slick: setOption cannot change on or signal. Pass them when creating the carousel.");
    }

    const entries = Object.keys(source)
      .filter((key) => hasOwnProperty.call(Slick.defaults, key) || key === "onClone")
      .map((key) => [key, source[key as keyof SlickOptions]] as const)
      .filter(([, setting]) => setting !== undefined);
    if (entries.length === 0) return this;
    const patch: Partial<SlickOptions> = Object.fromEntries(entries);
    if (this.#deferMutation(() => this.setOption(patch))) return this;

    const previous = this.#options;
    this.#baseOptions = mergeOptions(this.#baseOptions, patch);
    if (entries.every(([key]) => liveOptions.has(key))) {
      this.#computeOptions();
      this.#applyLiveOptions(previous);
      return this;
    }

    const breakpointsChanged = patch.responsive !== undefined || patch.mobileFirst !== undefined;
    let breakpointChanged = false;
    if (this.#suspended) {
      let breakpoint: number | null = null;
      // Build now if the new options no longer resolve to "unslick".
      this.#runSetup(() => {
        if (breakpointsChanged) this.#registerBreakpoints();
        this.#computeOptions();
        breakpointChanged = this.#resumeIfNeeded();
        breakpoint = this.#activeBreakpoint;
        // Still suspended: watch the root as the new respondTo and observeResize ask.
        if (this.#suspended) {
          this.#resizeObserver?.disconnect();
          this.#resizeObserver = null;
          this.#enterSuspension();
        }
      });
      if (breakpointChanged && !this.#suspended && breakpoint === this.#activeBreakpoint) {
        fireEvent(this.#root, "breakpoint", { slick: this, breakpoint });
      }
      return this;
    }

    this.#runSetup(() => {
      if (breakpointsChanged) this.#registerBreakpoints();
      breakpointChanged = this.#updateBreakpoint(false, patch.responsive !== undefined);
      if (this.#destroyRequested) return;
      if (!breakpointChanged) this.#computeOptions();
      this.#rebuild(true);
      if (this.#destroyRequested) return;
      if (breakpointChanged) fireEvent(this.#root, "breakpoint", { slick: this, breakpoint: this.#activeBreakpoint });
      fireEvent(this.#root, "reInit", { slick: this });
    });
    if (breakpointChanged && this.#destroyed) {
      fireEvent(this.#root, "breakpoint", { slick: this, breakpoint: this.#activeBreakpoint });
    }
    return this;
  }

  #applyLiveOptions(previous: EffectiveOptions): void {
    const { autoplay, autoplaySpeed, draggable, fade, pauseOnFocus, zIndex } = this.#options;
    if (autoplay !== previous.autoplay) {
      this.#pageHidden = this.#root.ownerDocument.hidden;
    }
    if (autoplay !== previous.autoplay || autoplaySpeed !== previous.autoplaySpeed) this.#autoPlay();
    if (draggable !== previous.draggable) this.#list?.classList.toggle("draggable", draggable);
    if (pauseOnFocus !== previous.pauseOnFocus) {
      this.#focussed = pauseOnFocus && this.#root.contains(this.#root.ownerDocument.activeElement);
    }
    if (fade && zIndex !== previous.zIndex) {
      // Move the existing layers together without resetting an in-progress fade.
      for (const slide of this.#slides) {
        slide.style.zIndex = String(Number(slide.style.zIndex) + zIndex - previous.zIndex);
      }
    }
  }

  setPosition(): this {
    if (this.#deferMutation(() => this.setPosition()) || this.#suspended) return this;
    this.#position();
    return this;
  }

  #position(loading = false): void {
    if (this.#destroyed || this.#destroyRequested || this.#suspended) return;
    const canObserve = typeof ResizeObserver !== "undefined";
    if (canObserve) {
      this.#layoutWidth = this.#rootWidth();
      if (this.#layoutWidth === 0) return;
    }
    this.#setDimensions();
    this.#setHeight();
    if (this.#options.fade === false) {
      // Batch the width write with slide sizing before getLeft reads layout.
      if (this.#indicator) this.#sizeIndicator();
      this.#setCSS(this.#getLeft(this.#currentSlide));
    } else this.#setFade();
    // Measure after our own writes so a resulting observer callback is a no-op.
    // #init positions again once the document is parsed, and measures the result then.
    if (canObserve && this.#options.observeResize && !(loading && document.readyState !== "loading")) {
      this.#layoutWidth = this.#rootWidth();
    }
    fireEvent(this.#root, "setPosition", { slick: this });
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

  #focusSlideOrList(slide?: HTMLElement): void {
    const list = this.#list;
    slide?.focus({ preventScroll: true });
    if (!this.#destroyed && this.#list === list && (!slide || slide.ownerDocument.activeElement !== slide)) {
      list?.focus({ preventScroll: true });
    }
  }

  #setSlideClasses(index: number): void {
    let centerOffset: number, indexOffset: number, remainder: number;
    const build = this.#buildEvents;
    const allSlides = directTrackSlides(this.#slideTrack, ".slick-slide");
    const originalSlides = this.#slides;
    const currentSlide = originalSlides[index];

    removeClassName(allSlides, "slick-active", "slick-center", "slick-current");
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
      if (this.#exactPosition && !this.#options.infinite) {
        const start = Math.max(0, Math.min(index, this.#slideCount - this.#options.slidesToShow));
        addClassToSlice(originalSlides, start, start + this.#options.slidesToShow, "slick-active");
      } else if (index >= 0 && index <= this.#slideCount - this.#options.slidesToShow) {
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
          !this.#exactPosition && this.#options.slidesToShow === this.#options.slidesToScroll &&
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

    const visibleSlides = allSlides.filter((slide) => slide.classList.contains("slick-active"));
    const activeElement = this.#root.ownerDocument.activeElement;
    const focusWillBeHidden = activeElement && allSlides.some(
      (slide) => !slide.classList.contains("slick-active") && slide.contains(activeElement),
    );

    for (const slide of visibleSlides) {
      slide.setAttribute("aria-hidden", "false");
      if (this.#options.accessibility && !slide.classList.contains("slick-cloned")) {
        const tabIndex = this.#authoredSlideAttribute(slide, "tabindex");
        setElementAttribute(slide, "tabindex", this.#options.focusOnChange && slide === currentSlide
          ? "0"
          : tabIndex);
      }
    }

    if (focusWillBeHidden) {
      this.#focusSlideOrList(currentSlide?.classList.contains("slick-active") ? currentSlide : undefined);
      if (this.#destroyed || this.#destroyRequested || this.#buildEvents !== build ||
          (currentSlide && !currentSlide.classList.contains("slick-current"))) return;
    }

    for (const slide of allSlides) {
      const visible = slide.classList.contains("slick-active");
      if (!visible) slide.setAttribute("aria-hidden", "true");
      if (this.#options.accessibility && (!visible || slide.classList.contains("slick-cloned"))) setElementAttribute(slide, "tabindex", "-1");
    }
    this.#updateDescendantTabOrder();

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

  #selectHandler(event: Event): void {
    if (!this.#ownsEvent(event)) return;
    const targetSlide = closestSlickSlide(event.target);
    if (!targetSlide || targetSlide.parentElement !== this.#slideTrack) return;
    let index = parseInt(
      targetSlide.getAttribute("data-slick-index") ?? "0",
      10,
    );
    if (Number.isNaN(index)) index = 0;
    if (this.#slideCount <= this.#options.slidesToShow) {
      this.#slideHandler(index, false, true);
      return;
    }
    this.#slideHandler(index);
  }

  #slideHandler(index: number, sync = false, dontAnimate = false, autoplay = false, exact = false): void {
    if (this.#destroyed || this.#destroyRequested || this.#slideCount === 0 || !Number.isFinite(index)) return;
    if (this.#animating && this.#options.waitForAnimate) return;
    const oldSlide = this.#currentSlide;
    if (this.#options.fade && oldSlide === index) return;

    const slidesToScroll = this.#options.slidesToScroll;
    // An element selects an original even if it is beyond the final pagination step.
    if (!exact && !this.#options.infinite && (index < 0 || index > this.#lastNavigableIndex())) {
      if (!this.#options.fade) {
        const motion = this.#startMotion(oldSlide, autoplay);
        const complete = () => this.#completeMotion(motion);
        if (!dontAnimate && this.#slideCount > this.#options.slidesToShow) {
          if (this.#prefersReducedMotion()) this.#finishReducedMotion(motion);
          else this.#animateSlide(this.#getLeft(oldSlide), complete);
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
    const motion = this.#startMotion(animSlide, autoplay);
    const complete = () => this.#completeMotion(motion);
    this.#animating = true;
    fireEvent(this.#root, "beforeChange", { slick: this, currentSlide: oldSlide, nextSlide: animSlide });
    if (this.#motion !== motion || this.#destroyRequested) {
      complete();
      return;
    }
    this.#currentSlide = animSlide;
    this.#exactPosition = exact;
    this.#setSlideClasses(animSlide);
    if (!sync && animSlide !== oldSlide) this.#asNavFor(animSlide, autoplay);
    if (this.#motion !== motion || this.#destroyRequested) {
      complete();
      return;
    }
    this.#updateDots();
    this.#updateArrows();

    if (!dontAnimate && this.#prefersReducedMotion()) {
      this.#finishReducedMotion(motion);
      return;
    }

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

  #prefersReducedMotion(): boolean {
    return this.#options.respectReducedMotion &&
      this.#root.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  }

  #finishReducedMotion(motion: SlideMotion): void {
    // Disable transitions until the final styles take effect. Restoring a transition
    // shorthand alone can leave a running transition active for that property.
    const elements = new Set(this.#motionTransitions.keys());
    if (this.#list) elements.add(this.#list);
    if (this.#options.fade) {
      for (const slide of this.#slides) elements.add(slide);
    } else if (this.#slideTrack) {
      elements.add(this.#slideTrack);
    }
    for (const element of elements) {
      if (!this.#motionTransitions.has(element)) this.#motionTransitions.set(element, element.style.transition);
      element.style.transition = "none";
    }
    this.#cancelAnimationFrames();
    for (const pending of this.#motions) pending.done = true;
    this.#setHeight();
    if (this.#options.fade) this.#setFade();
    else this.#setCSS(this.#getLeft(this.#currentSlide));
    void this.#list?.offsetWidth;
    this.#clearMotionTransitions();
    this.#completeMotion(motion);
  }

  #startLoad(): void {
    for (const element of this.#loadingControls()) element.style.display = "none";
    this.#root.classList.add("slick-loading");
  }

  #swipeStart(event: PointerEvent): void {
    if (!this.#ownsEvent(event) || this.#gesture) return;
    this.#suppressClick = false;
    if (!event.isPrimary || event.button !== 0 || !this.#options.swipe ||
        (event.pointerType === "mouse" ? !this.#options.draggable : !this.#options.touchMove) ||
        !this.scrollable ||
        !(event.target instanceof Element)) return;

    const dimension = this.#options.verticalSwiping ? this.#listHeight : this.#listWidth;
    // Capturing on the pressed element preserves the normal target of taps and clicks.
    const target = event.target;
    if (event.isTrusted) target.setPointerCapture(event.pointerId);
    this.#gesture = {
      id: event.pointerId,
      target,
      startX: event.clientX,
      startY: event.clientY,
      minSwipe: (dimension ?? 0) / this.#options.touchThreshold,
      length: 0,
      direction: "left",
      edgeHit: false,
      trackMoved: false,
      suppressClick: false,
    };
  }

  #swipeMove(event: PointerEvent): void {
    const gesture = this.#gesture;
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    const verticalSwipe = this.#options.verticalSwiping;
    const distance = verticalSwipe ? dy : dx;
    const crossDistance = verticalSwipe ? dx : dy;
    const length = Math.abs(distance);
    gesture.suppressClick ||= Math.max(length, Math.abs(crossDistance)) > 10;
    if (!gesture.axis) {
      if (Math.max(length, Math.abs(crossDistance)) <= 4) return;
      gesture.axis = length >= Math.abs(crossDistance) ? "swipe" : "scroll";
    }
    if (gesture.axis !== "swipe") return;

    this.#list?.classList.add("dragging");
    if (event.cancelable) event.preventDefault();

    const forward = (distance < 0) !== (!verticalSwipe && this.#options.rtl);
    gesture.direction = verticalSwipe ? forward ? "down" : "up" : forward ? "left" : "right";
    gesture.length = length;
    gesture.edgeHit = !this.#options.infinite && (forward
      ? this.#currentSlide >= this.#lastNavigableIndex()
      : this.#currentSlide === 0);

    if (this.#animating) return;
    const friction = gesture.edgeHit ? this.#options.edgeFriction : 1;
    const scale = this.#options.vertical && !verticalSwipe
      ? this.#listWidth ? (this.#listHeight ?? 0) / this.#listWidth : 0
      : 1;
    const offset = (forward ? -1 : 1) * length * friction * scale;
    const left = this.#getLeft(this.#currentSlide);
    this.#swipeLeft = left + offset;
    if (!this.#options.fade && this.#options.touchMove && (offset !== 0 || gesture.trackMoved)) {
      this.#setCSS(this.#swipeLeft);
      gesture.trackMoved = offset !== 0;
    }
  }

  #swipeEnd(event: PointerEvent): void {
    const gesture = this.#gesture;
    if (!gesture || event.pointerId !== gesture.id) return;
    this.#releaseGesture(gesture);
    this.#suppressClick = gesture.suppressClick || gesture.trackMoved;
    if (gesture.axis !== "swipe") return;

    const { direction, edgeHit, length, minSwipe, trackMoved } = gesture;
    const track = this.#slideTrack;
    if (edgeHit) fireEvent(this.#root, "edge", { slick: this, direction });
    if (this.#destroyed || this.#slideTrack !== track) return;

    if (length >= minSwipe) {
      const forward = direction === "left" || direction === "down";
      const index = this.#currentSlide + (forward ? 1 : -1) * this.#getSlideCount();
      const destination = this.#options.swipeToSlide ? this.#checkNavigable(index) : index;
      this.#swipeLeft = null;
      const inRange = destination >= 0 && destination <= this.#lastNavigableIndex();
      if (trackMoved || this.#options.infinite || inRange) this.#slideHandler(destination);
      fireEvent(this.#root, "swipe", { slick: this, direction });
    } else {
      this.#swipeLeft = null;
      if (trackMoved) this.#slideHandler(this.#currentSlide);
    }
  }

  #releaseGesture(gesture: PointerGesture): void {
    this.#gesture = null;
    this.#list?.classList.remove("dragging");
    if (gesture.target.hasPointerCapture?.(gesture.id)) gesture.target.releasePointerCapture(gesture.id);
  }

  #cancelGesture(): void {
    const gesture = this.#gesture;
    if (!gesture) return;
    this.#releaseGesture(gesture);
    this.#suppressClick = gesture.suppressClick || gesture.trackMoved;
    this.#swipeLeft = null;
    if (gesture.trackMoved) this.#setCSS(this.#getLeft(this.#currentSlide));
  }

  unfilterSlides(): this {
    if (this.#deferMutation(() => this.unfilterSlides()) || this.#filter === null || this.#suspended) return this;
    this.#runSetup(() => {
      this.#filter = null;
      this.#unload();
      this.#applyFilter();
      this.#reinit();
    });
    return this;
  }

  #unload(resetSlides = true): void {
    this.#buildEvents?.abort();
    this.#buildEvents = null;
    this.#lazyBuild = null;
    this.#releaseControls();
    this.#listHovered = false;
    this.#dotsHovered = false;
    this.#autoPlayClear();
    this.#removeClones();
    if (!resetSlides) return;

    removeClassName(this.#slides, "slick-slide", "slick-active", "slick-visible", "slick-current");
    setAttributesOnElements(this.#slides, { "aria-hidden": "true" });
    for (const slide of this.#slides) slide.style.width = "";
  }

  #updateArrows(): void {
    if (
      this.#options.arrows === true &&
      this.#slideCount > this.#options.slidesToShow &&
      !this.#options.infinite
    ) {
      const lastSlide = this.#slideCount - (this.#options.centerMode ? 1 : this.#options.slidesToShow);
      const atStart = this.#currentSlide === 0;
      setArrowDisabledState(this.#prevArrow, atStart);
      setArrowDisabledState(this.#nextArrow, !atStart && this.#currentSlide >= lastSlide);
    }
  }

  #updateDots(): void {
    const items = directDotItems(this.#dots);
    const dotIndex = Math.floor(this.#currentSlide / this.#options.slidesToScroll);
    const activeDotIndex = this.#exactPosition ? Math.min(items.length - 1, dotIndex) : dotIndex;
    for (const [index, item] of items.entries()) {
      const active = index === activeDotIndex;
      item.classList.toggle("slick-active", active);
      if (this.#options.accessibility) {
        const button = item.querySelector('button[role="tab"]');
        if (button) setElementAttributes(button, {
          "aria-selected": active ? "true" : null,
          tabindex: active ? "0" : "-1",
        });
      }
    }
  }

  #visibility(): void {
    if (this.#options.autoplay) {
      this.#pageHidden = document.hidden;
    }
  }

  /* ============================================================== */
  /* Public event subscriptions                                         */
  /* ============================================================== */

  on<K extends SlickEventName>(
    name: K,
    handler: SlickEventHandler<K, this>,
    { signal, once }: { signal?: AbortSignal; once?: boolean } = {},
  ): () => void {
    if (this.#destroyed || signal?.aborted) return () => {};
    const type = `slick:${name}`;
    const listener = (event: Event) => {
      const { detail } = event as SlickEvent<K>;
      if (event.target !== this.#root || detail?.slick !== this) return;
      // Consume a once subscription only for its own instance, before invoking
      // the callback so that reentrant dispatch can't run it a second time.
      if (once) unsubscribe();
      handler.call(this, detail);
    };
    const unsubscribe = () => {
      if (!this.#eventSubscriptions.delete(subscription)) return;
      this.#root.removeEventListener(type, listener);
      signal?.removeEventListener("abort", unsubscribe);
    };
    const subscription: EventSubscription = { name, handler, unsubscribe };
    this.#eventSubscriptions.add(subscription);
    this.#root.addEventListener(type, listener);
    signal?.addEventListener("abort", unsubscribe, { once: true });
    return unsubscribe;
  }

  off<K extends SlickEventName>(name: K, handler?: SlickEventHandler<K, this>): this;
  off(): this;
  off(name?: SlickEventName, handler?: (detail: never) => unknown): this {
    for (const subscription of this.#eventSubscriptions) {
      if (name !== undefined && subscription.name !== name) continue;
      if (handler && subscription.handler !== handler) continue;
      subscription.unsubscribe();
      if (handler) break;
    }
    return this;
  }
}

export default Slick;
