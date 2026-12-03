// This function is serialized into the page before the application loads.
export function installResourceTracker() {
  const roots = new Set<Element>();
  const listeners = new Set<{
    target: EventTarget;
    type: string;
    listener: EventListenerOrEventListenerObject;
    registered: EventListenerOrEventListenerObject;
    wasDescendant: boolean;
    capture: boolean;
    signal?: AbortSignal;
  }>();
  const nativeAdd = EventTarget.prototype.addEventListener;
  const nativeRemove = EventTarget.prototype.removeEventListener;

  function isDescendant(target: EventTarget) {
    return (
      target instanceof Node &&
      Array.from(roots).some((root) => root !== target && root.contains(target))
    );
  }

  function findListener(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    capture: boolean,
  ) {
    return Array.from(listeners).find(
      (binding) =>
        binding.target === target &&
        binding.type === type &&
        binding.listener === listener &&
        binding.capture === capture &&
        !binding.signal?.aborted,
    );
  }

  EventTarget.prototype.addEventListener = function (type, listener, options) {
    const capture =
      typeof options === "boolean" ? options : Boolean(options?.capture);
    const signal = typeof options === "object" ? options?.signal : undefined;
    if (!listener || signal?.aborted) {
      return nativeAdd.call(this, type, listener, options);
    }
    if (findListener(this, type, listener, capture)) return;

    const binding = {
      target: this,
      type,
      listener,
      registered: listener,
      capture,
      wasDescendant: isDescendant(this),
      signal,
    };
    if (typeof options === "object" && options?.once) {
      binding.registered = function (this: EventTarget, event: Event) {
        listeners.delete(binding);
        if (typeof listener === "function") listener.call(this, event);
        else listener.handleEvent(event);
      };
    }
    nativeAdd.call(this, type, binding.registered, options);
    listeners.add(binding);
  };

  EventTarget.prototype.removeEventListener = function (
    type,
    listener,
    options,
  ) {
    const capture =
      typeof options === "boolean" ? options : Boolean(options?.capture);
    const binding = findListener(this, type, listener, capture);
    nativeRemove.call(this, type, binding?.registered ?? listener, options);
    if (binding) listeners.delete(binding);
  };

  const intervals = new Set<number>();
  const timeouts = new Set<number>();
  const frames = new Set<number>();
  const browser: Window = window;
  const nativeSetTimeout = browser.setTimeout.bind(browser);
  const nativeClearTimeout = browser.clearTimeout.bind(browser);
  const nativeSetInterval = browser.setInterval.bind(browser);
  const nativeClearInterval = browser.clearInterval.bind(browser);
  const nativeRequestFrame = browser.requestAnimationFrame.bind(browser);
  const nativeCancelFrame = browser.cancelAnimationFrame.bind(browser);

  browser.setTimeout = (handler, delay, ...args) => {
    const id = nativeSetTimeout(() => {
      timeouts.delete(id);
      if (typeof handler === "function") handler.apply(window, args);
      else window.eval(handler);
    }, delay);
    timeouts.add(id);
    return id;
  };
  browser.setInterval = (handler, delay, ...args) => {
    const id = nativeSetInterval(handler, delay, ...args);
    intervals.add(id);
    return id;
  };
  function forgetTimer(id?: number) {
    if (id === undefined) return;
    // Both native clearing methods use the same ID pool.
    timeouts.delete(id);
    intervals.delete(id);
  }
  browser.clearTimeout = (id) => {
    forgetTimer(id);
    nativeClearTimeout(id);
  };
  browser.clearInterval = (id) => {
    forgetTimer(id);
    nativeClearInterval(id);
  };
  browser.requestAnimationFrame = (callback) => {
    const id = nativeRequestFrame((timestamp) => {
      frames.delete(id);
      callback(timestamp);
    });
    frames.add(id);
    return id;
  };
  browser.cancelAnimationFrame = (id) => {
    frames.delete(id);
    nativeCancelFrame(id);
  };

  function trackObservers<
    T extends object,
    Target extends Node,
    Args extends unknown[],
  >(prototype: {
    observe(this: T, target: Target, ...args: Args): void;
    disconnect(this: T): void;
    unobserve?(this: T, target: Target): void;
  }) {
    const active = new Map<T, Set<Target>>();
    const { observe, unobserve, disconnect } = prototype;
    prototype.observe = function (target, ...args) {
      observe.call(this, target, ...args);
      const targets = active.get(this) ?? new Set<Target>();
      targets.add(target);
      active.set(this, targets);
    };
    if (unobserve) {
      prototype.unobserve = function (target) {
        unobserve.call(this, target);
        const targets = active.get(this);
        targets?.delete(target);
        if (!targets?.size) active.delete(this);
      };
    }
    prototype.disconnect = function () {
      disconnect.call(this);
      active.delete(this);
    };
    return active;
  }

  const resize = trackObservers(ResizeObserver.prototype);
  const intersection = trackObservers(IntersectionObserver.prototype);
  const mutation = trackObservers(MutationObserver.prototype);
  return {
    roots,
    read() {
      const counts = { window: 0, document: 0, root: 0, descendants: 0 };
      for (const binding of listeners) {
        if (binding.signal?.aborted) continue;
        const { target, wasDescendant } = binding;
        if (target === window) counts.window++;
        else if (target === document) counts.document++;
        else if (target instanceof Element && roots.has(target)) counts.root++;
        // Keep counting a listener after its carousel-owned node is detached.
        else if (wasDescendant || isDescendant(target)) counts.descendants++;
      }
      return {
        listeners: counts,
        timers: {
          intervals: intervals.size,
          timeouts: timeouts.size,
          frames: frames.size,
        },
        observers: {
          resize: resize.size,
          intersection: intersection.size,
          mutation: mutation.size,
        },
      };
    },
  };
}
