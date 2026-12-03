import { Slick, slickEventRelays } from "./slick";
import type { JQuerySlickInstance, JQuerySlickOptions } from "./slick";

export {
  type JQuerySlick,
  type JQuerySlickInstance,
  type JQuerySlickOptions,
  type JQuerySlickResponsiveBlock,
  type SlickEvent,
  type SlickEventMap,
  type SlickDomContent,
  type SlickFilter,
  type SlickOptions,
  type SlickResponsiveBlock,
  type SlickTarget,
  type SlickInstance,
} from "./slick";
export { Slick } from "./slick";

declare global {
  interface JQuery<TElement = HTMLElement> {
    slick(options?: JQuerySlickOptions): this;
    slick(methodName: "getSlick"): JQuerySlickInstance;
    slick(methodName: "slickCurrentSlide"): number;
    slick(methodName: string, ...args: unknown[]): unknown;
  }
}

interface JQueryHost {
  (value: Element): { trigger(name: string, args: unknown[]): unknown };
  fn: { slick?: unknown };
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

const eventHosts = new WeakSet<JQueryHost>();

function registerJQueryEventCompat(jq: JQueryHost): void {
  if (eventHosts.has(jq)) return;
  eventHosts.add(jq);
  const trigger = (name: string, slick: Slick, ...args: unknown[]) =>
    jq(slick.element).trigger(name, [slick, ...args]);
  // Keep the legacy argument order and wrap image arguments in jQuery.
  slickEventRelays.add({
    init: ({ slick }) => trigger("init", slick),
    reInit: ({ slick }) => trigger("reInit", slick),
    destroy: ({ slick }) => trigger("destroy", slick),
    unslick: ({ slick, breakpoint }) => trigger("unslick", slick, breakpoint ?? undefined),
    breakpoint: ({ slick, breakpoint }) => trigger("breakpoint", slick, breakpoint),
    setPosition: ({ slick }) => trigger("setPosition", slick),
    beforeChange: ({ slick, currentSlide, nextSlide }) =>
      trigger("beforeChange", slick, currentSlide, nextSlide),
    afterChange: ({ slick, currentSlide }) => trigger("afterChange", slick, currentSlide),
    swipe: ({ slick, direction }) => trigger("swipe", slick, direction),
    edge: ({ slick, direction }) => trigger("edge", slick, direction),
    lazyLoaded: ({ slick, image, source }) => trigger("lazyLoaded", slick, jq(image), source),
    lazyLoadError: ({ slick, image, source }) => trigger("lazyLoadError", slick, jq(image), source),
    allImagesLoaded: ({ slick }) => trigger("allImagesLoaded", slick),
  });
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
