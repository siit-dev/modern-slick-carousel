import { Slick, destroyWithUnslickEvent, slickEventRelays } from "./slick";
import type { JQuerySlickInstance, JQuerySlickOptions, SlickOptions } from "./slick";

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

const actionCommands = {
  slickNext: "next", next: "next",
  slickPrev: "prev", prev: "prev",
  slickGoTo: "goTo", goTo: "goTo",
  slickPause: "pause", pause: "pause",
  slickPlay: "play", play: "play",
  slickAdd: "addSlide", addSlide: "addSlide",
  slickRemove: "removeSlide", removeSlide: "removeSlide",
  slickFilter: "filterSlides", filterSlides: "filterSlides",
  slickUnfilter: "unfilterSlides", unfilterSlides: "unfilterSlides",
  slickSetOption: "setOption", setOption: "setOption",
  setPosition: "setPosition",
  refresh: "refresh",
  unslick: "destroy", destroy: "destroy",
} as const satisfies Record<string, keyof Slick>;

type ActionCommand = keyof typeof actionCommands;

declare global {
  interface JQuery<TElement = HTMLElement> {
    slick(options?: JQuerySlickOptions): this;
    slick<K extends keyof SlickOptions>(
      methodName: "slickGetOption" | "getOption", key: K,
    ): K extends "on" | "signal" ? undefined : SlickOptions[K] | undefined;
    slick(methodName: "getSlick"): JQuerySlickInstance | undefined;
    slick(methodName: "slickCurrentSlide" | "currentSlide"): number | undefined;
    slick(methodName: ActionCommand, ...args: unknown[]): this;
    slick(methodName: string, ...args: unknown[]): unknown;
  }
}

interface JQueryHost {
  (value: Element): { trigger(name: string, args: unknown[]): unknown };
  fn: { slick?: unknown };
}
type JQueryCollection = ArrayLike<Element>;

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
  jq: unknown,
  { replaceExisting = false }: { replaceExisting?: boolean } = {},
): boolean {
  if (!isJQueryHost(jq) || (jq.fn.slick && !replaceExisting)) return false;
  registerJQueryEventCompat(jq);

  jq.fn.slick = function (
    this: JQueryCollection,
    opt?: JQuerySlickOptions | string,
    ...args: unknown[]
  ): unknown {
    if (typeof opt !== "string") {
      for (let i = 0; i < this.length; i++) Slick.getOrCreateInstance(this[i], opt);
      return this;
    }

    switch (opt) {
      case "getSlick":
      case "slickCurrentSlide":
      case "currentSlide":
      case "slickGetOption":
      case "getOption":
        for (let i = 0; i < this.length; i++) {
          const instance = Slick.getInstance(this[i]);
          if (!instance) continue;
          if (opt === "getSlick") return instance;
          if (opt === "slickCurrentSlide" || opt === "currentSlide") return instance.currentSlide;
          return instance.getOption(args[0] as keyof SlickOptions);
        }
        return undefined;
    }

    if (!Object.prototype.hasOwnProperty.call(actionCommands, opt)) {
      throw new TypeError("Slick: unknown command " + opt);
    }
    const action = actionCommands[opt as ActionCommand];
    if (opt === "slickSetOption") args = args.slice(0, typeof args[0] === "string" ? 2 : 1);
    for (let i = 0; i < this.length; i++) {
      const instance = Slick.getInstance(this[i]);
      if (!instance) continue;
      if (opt === "unslick") destroyWithUnslickEvent(instance);
      else Reflect.apply(instance[action], instance, args);
    }
    return this;
  };
  return true;
}

export default Slick;
