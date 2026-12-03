import { Slick } from "./full";
import type { JQuerySlickInstance, JQuerySlickOptions } from "./slick";

export {
  type JQuerySlick,
  type JQuerySlickInstance,
  type JQuerySlickOptions,
  type JQuerySlickResponsiveBlock,
  type SlickEventMap,
  type SlickDomContent,
  type SlickFilter,
  type SlickOptions,
  type SlickResponsiveBlock,
  type SlickTarget,
  type SlickInstance,
} from "./slick";
export { Slick } from "./full";

declare global {
  interface JQuery<TElement = HTMLElement> {
    slick(options?: JQuerySlickOptions): this;
    slick(methodName: "getSlick"): JQuerySlickInstance;
    slick(methodName: "slickCurrentSlide"): number;
    slick(methodName: string, ...args: unknown[]): unknown;
  }

  interface HTMLElement {
    slick?: JQuerySlickInstance;
  }
}

type DynamicHandler = (this: unknown, ...args: unknown[]) => unknown;
type SpecialEvent = {
  __modernSlickCompat?: boolean;
  handle?: DynamicHandler;
};
interface JQueryEvent {
  target?: EventTarget | null;
  originalEvent?: { detail?: unknown };
  handleObj: { handler: DynamicHandler };
}
interface JQueryHost {
  (value: unknown): unknown;
  fn: { slick?: unknown };
  event?: { special?: Record<string, SpecialEvent> };
}
type JQueryCollection = ArrayLike<HTMLElement>;

function getJQuery(): unknown {
  if (typeof window === "undefined") return undefined;
  const globals = window as Window & { jQuery?: unknown; $?: unknown };
  return globals.jQuery || globals.$;
}

function isJQueryHost(value: unknown): value is JQueryHost {
  return typeof value === "function" && "fn" in value &&
    typeof value.fn === "object" && value.fn !== null;
}

const SLICK_EVENT_NAMES = [
  "init", "beforeChange", "afterChange", "breakpoint", "setPosition",
  "swipe", "edge", "lazyLoaded", "lazyLoadError", "allImagesLoaded",
  "destroy", "unslick", "reInit",
];

function registerJQueryEventCompat(jq: JQueryHost): void {
  const specialEvents = jq.event?.special;
  if (!specialEvents) return;

  for (const eventName of SLICK_EVENT_NAMES) {
    const current = specialEvents[eventName] || {};
    if (current.__modernSlickCompat) continue;

    const originalHandle = current.handle;
    specialEvents[eventName] = {
      ...current,
      __modernSlickCompat: true,
      handle(this: unknown, ...args: unknown[]) {
        const [first, ...extras] = args;
        const event = first as JQueryEvent;
        const detail = event.originalEvent?.detail;
        const instance: unknown = Array.isArray(detail) ? detail[0] : undefined;
        const isSlickEvent = instance !== null && typeof instance === "object" &&
          "element" in instance && instance.element === event.target;
        const nativeArgs: unknown[] = extras.length === 0 && isSlickEvent &&
          Array.isArray(detail) ? [...detail] : extras;

        // The bridge, not the native full build, exposes jQuery image objects.
        if (isSlickEvent && (eventName === "lazyLoaded" || eventName === "lazyLoadError")) {
          if (nativeArgs[1] instanceof Element) nativeArgs[1] = jq(nativeArgs[1]);
        }
        const invokeArgs = [event, ...nativeArgs];
        return (originalHandle ?? event.handleObj.handler).apply(this, invokeArgs);
      },
    };
  }
}

export function registerJQueryPlugin(
  jq: unknown = getJQuery(),
  { replaceExisting = false }: { replaceExisting?: boolean } = {},
): boolean {
  if (!isJQueryHost(jq) || (jq.fn.slick && !replaceExisting)) return false;
  registerJQueryEventCompat(jq);

  jq.fn.slick = function (
    this: JQueryCollection,
    opt?: JQuerySlickOptions | string,
    ...args: unknown[]
  ): unknown {
    for (let i = 0; i < this.length; i++) {
      const el = this[i];
      if (typeof opt === "object" || typeof opt === "undefined") {
        if (!el.classList.contains("slick-initialized")) {
          new Slick(el, opt);
        }
      } else if (el.slick) {
        const method: unknown = Reflect.get(el.slick, opt);
        if (typeof method !== "function") throw new TypeError("Slick: unknown method " + opt);
        const result: unknown = Reflect.apply(method, el.slick, args);
        if (result !== undefined) return result;
      }
    }
    return this;
  };
  return true;
}

function domReady(cb: () => void): void {
  if (typeof document === "undefined") return;
  if (document.readyState !== "loading") cb();
  else document.addEventListener("DOMContentLoaded", cb, { once: true });
}

if (typeof window !== "undefined") {
  registerJQueryPlugin();
  domReady(() => registerJQueryPlugin());
}

export default Slick;
