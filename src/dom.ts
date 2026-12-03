/** Small internal collection for legacy Slick instance fields and event helpers. */
export type DomInput = string | Element | ArrayLike<Element> | Dom | null | undefined;
export type DomFilter = DomInput | ((this: Element, index: number, element: Element) => boolean);
export type DomEventHandler = (...args: never[]) => unknown;

const HTML_RE = /^(?:\s*(<[\w\W]+>)[^>]*)$/;

function elements(input: DomInput): Element[] {
  if (input == null) return [];
  if (input instanceof Dom) return input.get();
  if (typeof input === "string") {
    const value = input.trim();
    if (HTML_RE.test(value)) {
      // Markup options must contain trusted, developer-provided HTML.
      const template = document.createElement("template");
      template.innerHTML = value;
      return Array.from(template.content.children);
    }
    return Array.from(document.querySelectorAll(value));
  }
  if (input instanceof Element) return [input];
  return Array.from(input);
}

interface Binding {
  type: string;
  namespaces: string[];
  handler: DomEventHandler;
  listener: EventListener;
}

const bindings = new WeakMap<Element, Binding[]>();
function eventName(spec: string): { type: string; namespaces: string[] } {
  const [type, ...namespaces] = spec.split(".");
  return { type, namespaces: namespaces.filter(Boolean) };
}

export class Dom {
  private readonly elements: Element[];

  constructor(input?: DomInput, context?: DomInput) {
    this.elements = context !== undefined && typeof input === "string" &&
      !HTML_RE.test(input.trim())
      ? ([] as Element[]).concat(...elements(context).map(element => Array.from(element.querySelectorAll(input))))
      : elements(input);
  }

  get length(): number { return this.elements.length; }
  get(): Element[];
  get(index: number): Element | undefined;
  get(index?: number): Element[] | Element | undefined {
    return index === undefined ? this.elements.slice() :
      this.elements[index < 0 ? this.length + index : index];
  }

  filter(filter: DomFilter): Dom {
    if (typeof filter === "function") {
      return new Dom(this.elements.filter((element, index) =>
        filter.call(element, index, element)));
    }
    if (typeof filter === "string") {
      return new Dom(this.elements.filter(element => element.matches(filter)));
    }
    const included = new Set(elements(filter));
    return new Dom(this.elements.filter(element => included.has(element)));
  }

  not(input: DomInput): Dom {
    const excluded = new Set(elements(input));
    return new Dom(this.elements.filter(element => !excluded.has(element)));
  }

  hasClass(name: string): boolean {
    return this.elements.some(element => element.classList.contains(name));
  }

  addClass(names: string): this {
    for (const element of this.elements) element.classList.add(...names.split(/\s+/).filter(Boolean));
    return this;
  }

  remove(): void {
    this.off();
    for (const element of this.elements) element.remove();
  }

  on(spec: string, handler: DomEventHandler): this {
    for (const element of this.elements) {
      const list = bindings.get(element) ?? [];
      bindings.set(element, list);
      for (const name of spec.split(/\s+/).filter(Boolean)) {
        const { type, namespaces } = eventName(name);
        if (!type) continue;
        const listener: EventListener = event => {
          const detail: unknown = (event as CustomEvent<unknown>).detail;
          const args = Array.isArray(detail) ? detail : [];
          if (Reflect.apply(handler, element, [event, ...args]) === false) {
            event.preventDefault();
            event.stopPropagation();
          }
        };
        list.push({ type, namespaces, handler, listener });
        element.addEventListener(type, listener);
      }
    }
    return this;
  }

  off(spec?: string, handler?: DomEventHandler): this {
    const names = spec ? spec.split(/\s+/).filter(Boolean).map(eventName) : [];
    for (const element of this.elements) {
      const list = bindings.get(element) ?? [];
      const remaining = list.filter(binding => {
        const matches = !spec || ((!handler || handler === binding.handler) &&
          names.some(({ type, namespaces }) => (!type || type === binding.type) &&
            namespaces.every(ns => binding.namespaces.includes(ns))));
        if (matches) element.removeEventListener(binding.type, binding.listener);
        return !matches;
      });
      if (remaining.length) bindings.set(element, remaining);
      else bindings.delete(element);
    }
    return this;
  }

  trigger(name: string, detail: unknown[] = []): this {
    const { type } = eventName(name);
    for (const element of this.elements) {
      element.dispatchEvent(new CustomEvent(type, { bubbles: true, cancelable: true, detail }));
    }
    return this;
  }
}

export function collectElements(input?: DomInput, context?: DomInput): Dom {
  return new Dom(input, context);
}
