type EventHandler = (...args: never[]) => unknown;

interface Binding {
  type: string;
  namespaces: string[];
  handler: EventHandler;
  controller: AbortController;
}

const bindings = new WeakMap<Element, Binding[]>();

function eventName(spec: string): { type: string; namespaces: string[] } {
  const [type, ...namespaces] = spec.split(".");
  return { type, namespaces: namespaces.filter(Boolean) };
}

// Subscriptions belong to the root and stay registered across carousel rebuilds.
export function on(root: Element, spec: string, handler: EventHandler): void {
  const list = bindings.get(root) ?? [];
  bindings.set(root, list);
  for (const name of spec.split(/\s+/).filter(Boolean)) {
    const { type, namespaces } = eventName(name);
    if (!type) continue;
    const controller = new AbortController();
    root.addEventListener(type, (event) => {
      const detail: unknown = (event as CustomEvent<unknown>).detail;
      const args = Array.isArray(detail) ? detail : [];
      if (Reflect.apply(handler, root, [event, ...args]) === false) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, { signal: controller.signal });
    list.push({ type, namespaces, handler, controller });
  }
}

export function off(root: Element, spec?: string, handler?: EventHandler): void {
  const names = spec ? spec.split(/\s+/).filter(Boolean).map(eventName) : [];
  const remaining = (bindings.get(root) ?? []).filter((binding) => {
    const matches = !spec || ((!handler || handler === binding.handler) &&
      names.some(({ type, namespaces }) => (!type || type === binding.type) &&
        namespaces.every(ns => binding.namespaces.includes(ns))));
    if (matches) binding.controller.abort();
    return !matches;
  });

  if (remaining.length) bindings.set(root, remaining);
  else bindings.delete(root);
}
