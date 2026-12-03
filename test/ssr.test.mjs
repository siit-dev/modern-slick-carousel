// The entries must import without a DOM, as during server rendering.
import { strict as assert } from "node:assert";

assert.equal(typeof globalThis.HTMLElement, "undefined", "runs without DOM globals");
const { defineSlickElement, SlickCarouselElement } = await import("../dist/element.js");
const { default: Slick } = await import("../dist/modern-slick.js");

assert.equal(typeof SlickCarouselElement, "function");
assert.equal(defineSlickElement(), undefined, "no registry: nothing to define");
assert.equal(typeof Slick, "function");
console.log("Server-side import of the core and element entries works ✅");
