/**
 * Verifies the demo page (`demo/index.html`) loads and initialises every
 * carousel using the native ESM build with no jQuery on the page.
 */

import { JSDOM } from "jsdom";
import { strict as assert } from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const html = fs.readFileSync(path.join(root, "demo/index.html"), "utf8");

const dom = new JSDOM(
  html.replace(/<script type="module" src="\.\/app\.mjs"><\/script>/, ""),
  {
    url: "http://localhost/",
    pretendToBeVisual: true,
    resources: undefined, // do not fetch external resources
  },
);

(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).Element = dom.window.Element;
(globalThis as any).HTMLElement = dom.window.HTMLElement;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).Event = dom.window.Event;
(globalThis as any).CustomEvent = dom.window.CustomEvent;
(globalThis as any).DocumentFragment = dom.window.DocumentFragment;
(globalThis as any).AbortController = dom.window.AbortController;
(globalThis as any).getComputedStyle = dom.window.getComputedStyle;
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
(globalThis as any).requestAnimationFrame = (cb: any) =>
  dom.window.setTimeout(() => cb(performance.now()), 0);

const { default: Slick } = await import(pathToFileURL(path.join(root, "demo/app.mjs")).href + "?v=1");

// Wait one tick so the imported module can execute.
await new Promise((r) => dom.window.setTimeout(r, 50));

const document = dom.window.document;

// 1. No jQuery is in scope (proves the demo really is jQuery-free).
assert.equal((dom.window as any).jQuery, undefined, "no jQuery is loaded");
assert.equal((dom.window as any).$, undefined, "no $ is loaded");

// 2. The page loads the ESM entrypoints.
assert.equal(
  (dom.window as any).Slick,
  undefined,
  "window.Slick is not exposed by the ESM demo",
);

// 3. Every section.slider was initialised.
const sliders = document.querySelectorAll("section.slider");
assert.ok(
  sliders.length >= 9,
  "demo defines ≥9 sliders, got " + sliders.length,
);
sliders.forEach((s, i) => {
  assert.ok(
    s.classList.contains("slick-initialized"),
    `slider #${i} (${s.className}) is initialised`,
  );
  assert.ok(s.querySelector(".slick-track"), `slider #${i} has a slick-track`);
});

// 4. The event log captures synchronous init and reads navigation details.
const log = document.getElementById("log")!;
assert.equal(log.textContent?.match(/\binit\b/g)?.length, sliders.length);
const regular = Slick.getInstance(document.querySelector(".regular"));
assert.ok(regular);
const block = regular.slides[4].querySelector("img")!;
regular.goTo(block, true).pause();
assert.equal(regular.currentSlide, 4);
assert.match(log.textContent ?? "", /afterChange \{"currentSlide":4\}/);

console.log(
  "Demo page smoke test: " +
    sliders.length +
    " carousels initialised, no jQuery present ✅",
);
