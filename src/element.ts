/**
 * `<slick-carousel>`: a custom element that runs a Slick carousel on its own children.
 *
 * The entry is small. It loads the carousel code with a dynamic import the first time an
 * element starts, so a page pays for Slick only once a carousel is about to be used.
 */
import type { Slick, SlickOptions, SlickTarget } from "./slick";

type SlickModule = typeof import("./slick");
type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; settled: boolean };

let core: Promise<SlickModule> | undefined;

function loadCore(): Promise<SlickModule> {
  // Forget a failure, in case the browser fetches the module again on the next start.
  return core ??= import("./slick").catch((error: unknown) => {
    core = undefined;
    throw error;
  });
}

function deferred<T>(): Deferred<T> {
  const result = { settled: false } as Deferred<T>;
  result.promise = new Promise<T>((resolve) => {
    result.resolve = (value) => {
      result.settled = true;
      resolve(value);
    };
  });
  return result;
}

/**
 * Whether the HTML parser has finished the element's children. While the page loads, the
 * parser adds a following sibling to the element, or to an ancestor, only after closing it.
 */
function parsed(element: Element): boolean {
  if (element.ownerDocument.readyState !== "loading") return true;
  for (let node: Node | null = element; node; node = node.parentNode) {
    if (node.nextSibling) return true;
  }
  return false;
}

/** Resolve once the parser has finished the element's children. */
function whenParsed(element: Element, signal: AbortSignal): Promise<void> {
  if (parsed(element)) return Promise.resolve();
  const document = element.ownerDocument;
  return new Promise((resolve) => {
    const check = () => {
      if (!parsed(element)) return;
      stop();
      resolve();
    };
    // Each batch of parsed nodes can reveal that the parser moved past the element.
    const observer = new MutationObserver(check);
    const stop = () => {
      observer.disconnect();
      document.removeEventListener("DOMContentLoaded", check);
      signal.removeEventListener("abort", stop);
    };
    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", check);
    signal.addEventListener("abort", stop, { once: true });
  });
}

function navPartners(target: SlickTarget): Element[] {
  if (!target) return [];
  if (typeof target === "string") return Array.from(document.querySelectorAll(target));
  return "nodeType" in target ? [target as Element] : Array.from(target);
}

// Importing the entry must not fail where there is no DOM, such as server rendering.
const BaseElement = (typeof HTMLElement === "undefined" ? class {} : HTMLElement) as typeof HTMLElement;

/**
 * Runs a Slick carousel on its children while connected.
 *
 * - `options` attribute (JSON) and `options` property; the property wins, and the root's
 *   `data-slick` still applies on top, as for any Slick root. `reslick` defaults to `true`.
 * - `loading="lazy"` waits until the element comes within `lazy-margin` (default
 *   `"500px 0px"`) of the viewport. `activate()` starts it at once.
 * - Removing the element destroys the carousel. Moving it within one task keeps it.
 */
export class SlickCarouselElement extends BaseElement {
  static observedAttributes = ["options", "loading"];

  #options: Partial<SlickOptions> | undefined;
  #slick: Slick | undefined;
  #ready = deferred<Slick>();
  #connection: AbortController | null = null;
  #activateNow: (() => void) | null = null;
  #requested = false;
  #constructing = false;
  #optionsChanged = false;

  constructor() {
    super();
    // A property set before the element was defined hides the accessor. Adopt its value.
    if (Object.prototype.hasOwnProperty.call(this, "options")) {
      const own = this as { options?: Partial<SlickOptions> };
      const options = own.options;
      delete own.options;
      this.#options = options;
    }
  }

  /** Options merged over the `options` attribute. Changing them rebuilds a running carousel. */
  get options(): Partial<SlickOptions> {
    return this.#options ?? {};
  }

  set options(options: Partial<SlickOptions>) {
    this.#options = options;
    this.#optionsUpdated();
  }

  /** The carousel for the current connection, once created and until destroyed. */
  get slick(): Slick | undefined {
    return this.#slick?.destroyed ? undefined : this.#slick;
  }

  /** Resolves with the carousel when it's created for the current or next connection. */
  get ready(): Promise<Slick> {
    return this.#ready.promise;
  }

  /** Create the carousel without waiting for it to come into view. Safe to call repeatedly. */
  activate(): Promise<Slick> {
    this.#requested = true;
    if (this.#activateNow) this.#activateNow();
    // Retry after a failed start.
    else if (this.isConnected && !this.#connection) this.#connect();
    return this.ready;
  }

  connectedCallback(): void {
    // A move disconnects and reconnects in one task. The deferred teardown keeps the carousel.
    if (!this.#connection) this.#connect();
  }

  disconnectedCallback(): void {
    const connection = this.#connection;
    setTimeout(() => {
      if (!this.isConnected && connection === this.#connection) this.#stop();
    });
  }

  attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    if (previous === value) return;
    if (name === "options") this.#optionsUpdated();
    else if (name === "loading" && value !== "lazy") this.#activateNow?.();
  }

  #connect(): void {
    const connection = new AbortController();
    this.#connection = connection;
    void this.#start(connection);
  }

  async #start(connection: AbortController): Promise<void> {
    const { signal } = connection;
    try {
      await whenParsed(this, signal);
      if (!this.#requested && this.getAttribute("loading") === "lazy") await this.#whenNear(signal);
      const { Slick } = await loadCore();
      if (!signal.aborted) this.#create(Slick);
    } catch (error) {
      if (signal.aborted) return;
      console.error("<slick-carousel>: could not start the carousel", error);
      // activate(), new options or a reconnection try again.
      if (this.#connection === connection) this.#connection = null;
    }
  }

  #whenNear(signal: AbortSignal): Promise<void> {
    if (typeof IntersectionObserver === "undefined") return Promise.resolve();
    return new Promise((resolve) => {
      let observer: IntersectionObserver;
      const stop = () => {
        observer.disconnect();
        this.#activateNow = null;
      };
      const start = () => {
        stop();
        signal.removeEventListener("abort", stop);
        resolve();
      };
      const callback = (entries: IntersectionObserverEntry[]) => {
        if (entries.some((entry) => entry.isIntersecting)) start();
      };
      try {
        observer = new IntersectionObserver(callback, {
          rootMargin: this.getAttribute("lazy-margin") || "500px 0px",
        });
      } catch {
        // An invalid lazy-margin falls back to the default.
        observer = new IntersectionObserver(callback, { rootMargin: "500px 0px" });
      }
      this.#activateNow = start;
      signal.addEventListener("abort", stop, { once: true });
      observer.observe(this);
    });
  }

  #create(SlickClass: typeof Slick): void {
    let slick = SlickClass.getInstance(this);
    if (!slick) {
      // A copy of a built carousel, such as one inside a loop clone, stays a static copy.
      if (this.classList.contains("slick-initialized")) return;
      // Options set by a listener during construction take effect in a new build. Stop
      // after a few, in case a listener changes them on every build.
      for (let builds = 0; builds < 3; builds++) {
        this.#optionsChanged = false;
        this.#constructing = true;
        try {
          slick = new SlickClass(this, { reslick: true, ...this.#attributeOptions(), ...this.#options });
        } finally {
          this.#constructing = false;
        }
        if (!this.#optionsChanged || slick.destroyed) break;
        slick.destroy();
      }
    }
    this.#slick = slick;
    if (!slick || slick.destroyed) return;
    this.#ready.resolve(slick);
    // A lazy partner must exist for linked navigation to reach it.
    for (const partner of navPartners(slick.getOption("asNavFor"))) {
      if (partner !== this && partner instanceof SlickCarouselElement) void partner.activate();
    }
  }

  #attributeOptions(): Partial<SlickOptions> {
    const raw = this.getAttribute("options");
    if (!raw) return {};
    try {
      const options: unknown = JSON.parse(raw);
      if (options && typeof options === "object" && !Array.isArray(options)) {
        return options as Partial<SlickOptions>;
      }
    } catch {
      // Reported below.
    }
    console.warn("<slick-carousel>: the options attribute is not a JSON object", this);
    return {};
  }

  #stop(): void {
    this.#connection?.abort();
    this.#connection = null;
    this.#activateNow = null;
    this.#requested = false;
    this.#slick?.destroy();
    this.#slick = undefined;
    if (this.#ready.settled) this.#ready = deferred();
  }

  /** Rebuild with the new options, or start again after a failed start. */
  #optionsUpdated(): void {
    if (this.#constructing) {
      this.#optionsChanged = true;
      return;
    }
    // A pending start reads the options when it creates the carousel.
    if (!this.#slick && this.#connection) return;
    const connected = this.isConnected;
    if (this.#slick) this.#stop();
    if (!connected) return;
    this.#requested = true;
    this.#connect();
  }
}

/**
 * Register the element, by default as `<slick-carousel>`. Returns the registered class, or
 * `undefined` without a custom element registry (for example during server rendering).
 */
export function defineSlickElement(name = "slick-carousel"): typeof SlickCarouselElement | undefined {
  if (typeof customElements === "undefined") return undefined;
  const existing = customElements.get(name);
  if (existing) {
    if (existing === SlickCarouselElement || existing.prototype instanceof SlickCarouselElement) {
      return existing as typeof SlickCarouselElement;
    }
    throw new Error(`Slick: <${name}> is already defined by another element`);
  }
  // Each name needs its own constructor.
  const element = class extends SlickCarouselElement {};
  customElements.define(name, element);
  return element;
}

declare global {
  interface HTMLElementTagNameMap {
    "slick-carousel": SlickCarouselElement;
  }
}
