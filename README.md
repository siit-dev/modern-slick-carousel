# @smartimpact-it/modern-slick-carousel

A native-DOM TypeScript port of [Slick](https://github.com/kenwheeler/slick).
The goal is to preserve the commonly used options, methods, events, CSS classes
and visual behavior of Slick 1.8.1 while removing its runtime jQuery dependency
and incorporating relevant fixes from Slick 2.0.1.

This is a migration target, **not a drop-in replacement** for the original
jQuery plugin. The native API below is the supported integration surface.
Use the getters and documented methods to inspect and control an instance.

## Install

```sh
npm install @smartimpact-it/modern-slick-carousel
```

The package publishes ES2022 modules and TypeScript declarations. The minimum
browser versions are Chrome 88, Firefox 90 and Safari 15.4. The optional jQuery
bridge uses a separately supplied jQuery.

| Runtime feature | Chrome | Firefox | Safari |
| --- | --- | --- | --- |
| `Element.replaceChildren()` | 86 | 78 | 14 |
| Native private class fields and methods | 84 | 90 | 15 |
| `AbortSignal` in `addEventListener()` | 88 | 86 | 15.4 |

| Entry point | Purpose |
| --- | --- |
| `@smartimpact-it/modern-slick-carousel` | Native carousel with image lazy-loading. |
| `@smartimpact-it/modern-slick-carousel/jquery` | Optional transitional jQuery plugin bridge. |

Import `slick.css` for layout and optionally `slick-theme.css` for the default
arrow and dot presentation. The package ships the CSS, not the upstream
SCSS/LESS sources. Supply your own theme styles if needed.

The stylesheets are also exported at the legacy `slick/slick.css` and
`slick/slick-theme.css` paths. The theme uses CSS custom properties
(`--slick-arrow-color`, `--slick-dot-color`, `--slick-dot-character`,
`--slick-dot-character-active`, …) instead of the icon font and loader image.

> **Renamed package.** Versions 2.0.0–2.0.2 were published as
> `@smartimpact-it/modern-slick`. From 3.0.0 the package is
> `@smartimpact-it/modern-slick-carousel`; update the dependency and every import
> specifier. See [CHANGELOG.md](./CHANGELOG.md) for the breaking changes.

## Native usage

```html
<div class="js-carousel">
  <div>First slide</div>
  <div>Second slide</div>
  <div>Third slide</div>
  <div>Fourth slide</div>
</div>
```

```ts
import Slick from "@smartimpact-it/modern-slick-carousel";
import "@smartimpact-it/modern-slick-carousel/slick.css";
import "@smartimpact-it/modern-slick-carousel/slick-theme.css";

Slick.init(".js-carousel", { slidesToShow: 3 });
```

`Slick.init(element, options?)` returns one instance. A selector, array-like
collection or iterable returns an array of instances. The list is snapshotted
before initialization, so you can pass live collections. A selector with no
matches returns `[]`. An invalid selector throws.

`Slick.getOrCreateInstance(target, options?)` resolves one root and reuses an
instance of the same class. Options apply only on creation. A missing root or
an instance of a different Slick class throws.

`new Slick(root, options?)` initializes synchronously and throws for a missing
or already initialized root. The constructor, `getOrCreateInstance()` and
`getInstance()` use the first match when given a selector. `getInstance()`
returns `undefined` when there is no live instance on that root. For a known
HTML root, you can also use its typed instance property.

```ts
const root = document.querySelector<HTMLElement>(".js-carousel");
if (root) {
  root.slick?.next();
}
```

Options are merged in this order: defaults, constructor settings, and then
the root's optional JSON `data-slick` attribute (highest priority). Functions
and element references must be supplied in JavaScript. Malformed JSON is
ignored; supply valid option values.

Pass `signal` to tie the instance to an `AbortController`. Aborting destroys the
carousel. A signal already aborted at construction returns a destroyed instance
without changing the DOM or dispatching initialization events. Pass `on` and
`signal` in the JavaScript creation options. Both are ignored in `data-slick`
and responsive settings, and `getOption()` returns `undefined` for both.

### Lifecycle

- Create the instance when the root is connected and has measurable dimensions.
- Call `setPosition()` when a previously hidden container becomes visible or
  its dimensions change independently of a window resize.
- Call `destroy()` before discarding or replacing the carousel. Call
  `unslick()` if you also need the `unslick` event.
- A responsive setting of `"unslick"` destroys the instance, as in Slick 1.8.1.
  Recreate it explicitly when the viewport qualifies again. Do not reuse a
  destroyed instance; create a new one.
- Use native component lifecycle callbacks (for example, a custom element's
  `connectedCallback` and `disconnectedCallback`) to manage the instance and
  application-owned listeners.
- `element` returns the root; `slides` returns a read-only array snapshot of the
  currently managed original slide elements (excluding loop clones). Do not
  mutate the internal `$slider`, `$slides`, `$list`, `$slideTrack` or other
  legacy collection fields.

## Options

All options are optional. The base options combine `Slick.defaults`,
constructor settings, the root's `data-slick` JSON, and subsequent
`setOption()` changes, in that order. Each merge is shallow and copies own
enumerable keys. It ignores `undefined`, `__proto__`, `constructor`, and
`prototype`.

The active breakpoint overrides the base. `getOption()` returns the effective
value, including adjustments such as `slidesToScroll: 1` in center mode.
`setOption()` and `play()` update the base even while a breakpoint is active.
For example, if the active breakpoint sets `slidesToShow: 2` and you call
`setOption("slidesToShow", 3)`, the effective value remains `2` until you leave
that breakpoint. Setting `responsive` replaces the entire breakpoint list.
Pass `true` as the refresh argument to rebuild with the effective options.

| Option | Default | Description |
| --- | --- | --- |
| `slidesToShow` | `1` | Number of slides visible. |
| `slidesToScroll` | `1` | Number of slides advanced per navigation. Center mode and swipe-to-slide force this to one. |
| `initialSlide` | `0` | Zero-based initial slide index. |
| `infinite` | `true` | Loop by creating slide clones when needed. |
| `centerMode` | `false` | Center the active slide. |
| `centerPadding` | `"50px"` | Padding used by center mode. |
| `variableWidth` | `false` | Use slide widths from the DOM rather than uniform widths. |
| `adaptiveHeight` | `false` | Adjust list height to the current slide in single-slide horizontal mode. |
| `vertical` | `false` | Vertical layout. |
| `verticalSwiping` | `false` | Use vertical swipe gestures. |
| `rtl` | `false` | Right-to-left layout and navigation. |
| `rows` | `1` | Number of rows in grid mode. Set to zero to keep the original slides as track children without grid wrappers. |
| `slidesPerRow` | `1` | Slides per row in grid mode. |
| `slide` | `""` | Selector restricting which direct children become slides. |
| `responsive` | `null` | Array of breakpoint/settings pairs; settings may be partial options or `"unslick"`. |
| `mobileFirst` | `false` | Apply breakpoints above the threshold instead of below it. |
| `respondTo` | `"window"` | Breakpoint width source: `"window"`, `"slider"` or `"min"`. |
| `arrows` | `true` | Enable previous/next arrows. |
| `prevArrow`, `nextArrow` | Previous/Next buttons | Existing element, CSS selector or trusted HTML. |
| `appendArrows` | Slider root | Container element or selector for generated arrows. |
| `dots` | `false` | Enable pagination dots. |
| `dotsClass` | `"slick-dots"` | Dot-list CSS class. |
| `appendDots` | Slider root | Container element or selector for pagination. |
| `customPaging` | Numbered button | Callback `(slick, dotIndex) => content`. Prefer returning a new native button element for accessible pagination. |
| `accessibility` | `true` | Enable Slick's keyboard handling and ARIA updates. |
| `focusOnSelect` | `false` | Select a slide on click. |
| `focusOnChange` | `false` | Focus the current slide without scrolling. Autoplay moves focus only when it is already inside the carousel. |
| `autoplay` | `false` | Enable automatic navigation. |
| `autoplaySpeed` | `3000` | Autoplay interval in milliseconds. |
| `pauseOnHover`, `pauseOnFocus` | `true` | Pause autoplay on hover or focus. |
| `pauseOnDotsHover` | `false` | Pause autoplay while hovering pagination. |
| `draggable` | `true` | Enable mouse dragging. |
| `swipe` | `true` | Enable mouse, touch and pen swipe gestures. |
| `swipeToSlide` | `false` | Select the destination using the swipe distance. |
| `touchMove` | `true` | Enable touch and pen gestures and move the track during a drag. |
| `touchThreshold` | `5` | Swipe threshold divisor. |
| `edgeFriction` | `0.35` | Resistance at non-infinite edges. |
| `fade` | `false` | Use opacity transitions rather than slide movement. |
| `speed` | `500` | Animation duration in milliseconds. |
| `respectReducedMotion` | `true` | Complete slide, fade and adaptive-height animations immediately when the system requests reduced motion. |
| `cssEase` | `"ease"` | CSS transition easing. |
| `easing` | `"linear"` | JavaScript easing: `"linear"` or `"swing"`. Unknown names fall back to linear. |
| `useCSS` | `true` | Use CSS transitions for transform/fade animations; false uses native JavaScript. |
| `useTransform` | `true` | Use transforms for track movement; false animates left/top. |
| `waitForAnimate` | `true` | Ignore navigation while an animation is in progress. |
| `zIndex` | `1000` | Fade-slide stacking order. |
| `lazyLoad` | `"ondemand"` | `"ondemand"`, `"anticipated"` or `"progressive"`. |
| `onClone` | Not set | Native clone initialization callback; may return a cleanup function. |

In center mode, when all slides fit, fixed-width horizontal slides divide the
list's content width evenly and vertical lists size to the actual slide count.
The configured `slidesToShow` stays in effect as slides are added or removed.

Markup options and slide insertion strings must be trusted HTML. Prefer native
elements for dynamically generated controls.

### Animation behavior

With `useCSS: false`, movement, fade and adaptive-height animations use
`requestAnimationFrame`. JavaScript left/top movement (also used with
`useTransform: false`), height and opacity animations run in order on each
element. JavaScript transform animations run independently, as in Slick 1.8.1.
With `waitForAnimate: false`, a new CSS transition takes precedence over an
earlier one. Zero speed is immediate when no animation is queued.
Third-party jQuery easing plugins are not supported.

### Clones

Infinite mode creates additional DOM elements for the loop. IDs are stripped
from clones, and clones do not share application state or arbitrary native
event listeners with their originals. Use delegated listeners on the root
where possible. Resolve a rendered slide to its original with
`slick.getOriginalSlide(slide)`; the argument is the slide element, not an
arbitrary descendant. With grid mode enabled, that element may be a generated
grid slide.

For explicit initialization, supply the optional callback:

```ts
const slick = new Slick(element, {
  rows: 0,
  onClone(clone, original, instance) {
    const observer = new ResizeObserver(() => {
      // Update clone-specific behavior.
    });
    observer.observe(clone);
    // Optional: called before Slick removes this clone during rebuild/destroy.
    return () => observer.disconnect();
  },
});
```

Do not assume a cloned form or a cloned custom element is equivalent to the
original instance. Use the component's own lifecycle where possible, validate
form associations and delegated actions, and avoid infinite mode if a
component cannot safely be duplicated.

### Legacy image lazy-loading

Image lazy-loading is part of the main entry. Replace imports from the removed
`./full` entry with imports from the package root. Use `data-lazy` and the
optional `data-srcset` and `data-sizes` attributes to supply image sources.

```ts
import Slick from "@smartimpact-it/modern-slick-carousel";

const slick = new Slick(element, {
  rows: 0,
  lazyLoad: "anticipated",
});
```

Native lazy-load events include the image element.

## Methods and properties

Indices are zero-based. The familiar `slick*` method names and their shorter
native aliases are listed below. Instance state is available through read-only
getters. Use `getOption()` and `setOption()` to read and update options.

| Native method / property | Slick alias | Behavior |
| --- | --- | --- |
| `next()` | `slickNext()` | Navigate forward. |
| `prev()` | `slickPrev()` | Navigate backward. |
| `goTo(index, dontAnimate?)` | `slickGoTo(...)` | Navigate to a slide; pass true to skip animation. |
| `getCurrent()` | `slickCurrentSlide()` | Return the current slide index. |
| `pause()` | `slickPause()` | Pause autoplay. |
| `play()` | `slickPlay()` | Enable/start autoplay. |
| `addSlide(content, index?, addBefore?)` | `slickAdd(...)` | Insert a native node, node collection or trusted markup; without index, append (or prepend when the boolean argument is true). |
| `removeSlide(index, removeBefore?, removeAll?)` | `slickRemove(...)` | Remove a slide; boolean first argument selects first/last slide, and removeAll requests removal of all slides. |
| `filterSlides(filter)` | `slickFilter(...)` | Filter by selector, element collection or predicate `(index, element) => boolean`. |
| `unfilterSlides()` | `slickUnfilter()` | Restore the previously filtered slides. |
| `getOption(key)` | `slickGetOption(key)` | Get a typed option value. |
| `setOption(key, value, refresh?)` | `slickSetOption(...)` | Set a typed option. |
| `setOption(options, refresh?)` | `slickSetOption(...)` | Set several options. |
| `setPosition()` | Same | Recalculate dimensions and position. |
| `refresh()` | — | Rebuild the carousel with its current options. |
| `getSlick()` | Same | Return the instance. |
| `Slick.getInstance(target)` | — | Look up the live instance on a root or first selector match. |
| `destroy()` | — | Tear down the carousel. |
| `unslick()` | Same | Emit unslick and tear down the carousel. |
| `getOriginalSlide(slide)` | — | Resolve a loop clone to its original slide. |
| `element` | — | Root DOM element. |
| `slides` | — | Read-only snapshot of original managed slides. |
| `slideCount` | — | Count of currently managed original slides. |
| `currentSlide` | — | Current slide index. |
| `animating` | — | Whether a slide transition is active. |
| `unslicked` | — | Whether the instance has been destroyed. |

Add/remove return false for invalid indices; successful calls do not return a
value. Use the methods instead of manually modifying the generated track.
Pass `refresh: true` to setOption when changing an option that needs a rebuild:

```ts
const count: number = slick.getOption("slidesToShow");
slick.setOption("slidesToShow", count + 1, true);
slick.setOption({ dots: true, arrows: false }, true);
```

## 4.0.0 (unreleased)

- A filter stays applied across refreshes and breakpoint changes. Call
  `unfilterSlides()` to show all retained originals. `destroy()` restores them
  in order, including grid cells, with their original node identity.
- If setup throws, the carousel restores the DOM and releases its instance
  registration so you can retry. Mutations requested by setup callbacks run
  in order after `init`. Calling `destroy()` during setup aborts it and drops
  queued mutations.
- Slick restores adopted arrow and dot attributes when it replaces or
  releases those controls. Methods that change a destroyed carousel do
  nothing. Add and remove return `false`, and getters still work.
- Options follow the base and breakpoint precedence above. Autoplay creates
  an interval only when the effective `autoplay` is enabled.
- `asNavFor` forwards accepted moves using the destination index. Earlier
  CSS completions leave the latest transition active. Completed moves emit
  `afterChange` in navigation order.
- Lazy loading reuses each image's in-flight or completed request across
  refreshes. Image events follow the current build.
- Slide sizing uses fractional layout dimensions, so CSS transforms on the
  carousel or its ancestors do not change its measurements.
- When a slide hides the focused element, focus moves without scrolling to the
  new current slide or to the list. The list's keyboard focus outline can be
  styled with `--slick-focus-outline`. Arrow keys work from that fallback and
  are ignored in editable controls or when a modifier key is held.
- Pagination uses instance-scoped ARIA IDs, preserves authored slide IDs and
  keeps the tab and panel relationships current through rebuilds. Hidden slides
  and clones stay out of the tab order. Visible original slides recover their
  authored descendant `tabindex` values, and peeking slides remain clickable.
- `focusOnChange` moves focus without scrolling. Autoplay can move focus only
  when it is already inside the carousel.
- `respectReducedMotion` is enabled by default and checks the system preference
  at each animation. Slide movement, fades and adaptive height finish immediately
  when reduced motion is requested. Autoplay keeps its regular interval.
- Dragging and swiping use Pointer Events with pointer capture. Mouse dragging
  requires `draggable` and `swipe`. Touch and pen require `swipe` and `touchMove`.
  The list allows native vertical page scrolling in horizontal layouts and
  horizontal scrolling in vertical layouts. It suppresses the click after a
  drag. Nested carousels handle their own drag, swipe and `focusOnSelect` interactions.

## Events

`Slick` dispatches bubbling, non-cancelable `slick:<name>` events on the root.
Every event carries a typed `detail` object. `SlickEventMap` maps short names to
details, and `SlickEvent<"afterChange">` types a full DOM event.

| Short name | `detail` |
| --- | --- |
| `init`, `reInit`, `destroy`, `setPosition` | `{ slick }` |
| `unslick`, `breakpoint` | `{ slick, breakpoint }`, with `breakpoint` set to a number or `null` |
| `beforeChange` | `{ slick, currentSlide, nextSlide }` |
| `afterChange` | `{ slick, currentSlide }` |
| `swipe`, `edge` | `{ slick, direction }`, with `"left"`, `"right"`, `"up"` or `"down"` |
| `lazyLoaded`, `lazyLoadError` | `{ slick, image, source }`, with `image` typed as `HTMLImageElement` |
| `allImagesLoaded` | `{ slick }` in progressive lazy-load mode |

Use the `on` option to listen from the start of setup, including the first
`setPosition` and synchronous `init`. This example takes an uninitialized
root and an abort signal owned by the caller.

```ts
function mountCarousel(root: HTMLElement, signal: AbortSignal) {
  const slick = new Slick(root, {
    on: { afterChange: ({ currentSlide }) => {} },
    signal,
  });
  return slick;
}
```

On an existing instance, `slick.on(name, handler, { once, signal })` returns
an unsubscribe function. Both options are optional. The handler receives
`detail` and runs with `this` set to the instance. Instance subscriptions
receive only that instance's events, survive refreshes, and are removed after
`destroy` is delivered. Use `off(name, handler)` to remove one registration,
`off(name)` to remove all handlers for that name, or `off()` to remove all
instance subscriptions.

```ts
const unsubscribe = slick.on("afterChange", ({ currentSlide }) => {
  console.log(currentSlide);
});
unsubscribe();
```

Use DOM listeners when you want bubbling, such as delegation across several
carousels. Register before construction to catch synchronous setup events.
With an HTML root, TypeScript infers the event from its prefixed name.

```ts
root.addEventListener("slick:afterChange", (e) => e.detail.currentSlide);
```

## Migration from Slick 1.8.1

| jQuery integration | Native integration |
| --- | --- |
| `$(root).slick(options)` | `Slick.init(root, options)` |
| `$(root).slick("getSlick")` | `root.slick` or `Slick.getInstance(root)` |
| `$(root).slick("slickNext")` | `slick.next()` |
| `$(root).slick("unslick")` | `slick.unslick()` |
| `$(root).on("afterChange", handler)` | `slick.on("afterChange", handler)` or a native listener. |
| `slick.$slider`, `slick.$slides` | `slick.element`, `slick.slides` |
| jQuery DOM manipulation | `querySelector`, `classList`, native elements and arrays. |

Existing Slick class names and the generated list/track/slide structure are
retained. Test actual integrations rather than assuming exact DOM parity.
Preserve application-specific lazy initialization and responsive re-creation.
Replace redundant event relays with the built-in `slick:*` DOM events.

Infinite mode copies form controls with their `name` attributes intact.
Checking a radio in a clone can uncheck an original radio of the same name
in the same form. `FormData` includes every successful control, so original
and cloned text inputs with the same name produce repeated entries. Clones
also have their own custom element lifecycle. When Slick moves original
slides into or out of a connected track, their custom elements can disconnect
and reconnect.

Destroy restores the attributes Slick manages on the original slides and
adopted controls, and removes generated controls. Attributes Slick added
are removed when they were originally absent. Slide
additions, removals, filtering, and lazy-loaded image changes can persist
after teardown. With a slide selector, other siblings can shift relative to
the managed slides when the track is unwrapped. Grid teardown restores the
order of the managed slide elements. Whitespace and other non-element children
can be lost when grid wrappers are built. As in Slick 1.8.1, a slide mutation
during navigation can leave a queued completion for the pre-mutation slide index.

Clone initialization uses native DOM lifecycle callbacks, event delegation, or
`onClone`. jQuery data/events and third-party jQuery plugin state require
application-managed initialization.

### Optional transitional jQuery bridge

Use only if an existing integration still needs the plugin surface. New native
integrations do not need jQuery.

```ts
import $ from "jquery";
import { registerJQueryPlugin } from "@smartimpact-it/modern-slick-carousel/jquery";

registerJQueryPlugin($);
$(".carousel").slick({ slidesToShow: 2 });
```

The bridge uses the main carousel class and can register automatically against
a global jQuery. It does not replace an existing `$.fn.slick` by default.
For a lazy-loader placeholder, explicitly use
`registerJQueryPlugin($, { replaceExisting: true })` before marking the module
loaded. Never use that option to replace a live upstream carousel.
The bridge triggers the legacy short event names with their positional
arguments, including jQuery collections for lazy-load images. jQuery
namespaces such as `afterChange.gallery` work as usual.

## Development

```sh
npm ci
npm run typecheck
npm run build
npm run test:types
npm test
npx playwright install chromium firefox webkit
npm run test:playwright
npm run size
```

Type checking uses full strict mode. The build emits ES modules and declaration
files. The smoke and demo tests exercise the built bundles; Playwright exercises
real browser layout, animation and lifecycle behavior.

For the interactive native playground, build the package, serve the project
root (for example, `npx serve .`), and visit `/demo/`.

## License and upstream

MIT. Based on [slick-carousel](https://github.com/kenwheeler/slick) by Ken
Wheeler and its contributors. See the upstream [1.8.1 source](https://github.com/kenwheeler/slick/tree/v1.8.1)
and [2.0.1 release](https://github.com/kenwheeler/slick/releases/tag/v2.0.1)
for historical behavior and development context.
