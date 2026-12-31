# Changelog

All notable changes to `@smartimpact-it/modern-slick-carousel` are documented here.
This project follows [Semantic Versioning](https://semver.org/).

## 4.1.1 — 2027-01-01

### Changed

- Carousels start with fewer layouts. In phone emulation, 48 carousels on a page
  start about 30% faster than in 4.0.0, and a single one 7–11% faster.
- Moves with `adaptiveHeight` do less style and layout work, also during autoplay.
  A height change below one pixel is applied without an animation.
- The drag cursor applies only where there is a fine pointer, such as a mouse.
- After loading, all arrows and dots are checked before the first one is shown.
  If showing one arrow puts an `!important` display on another, that one's inline
  `display: none` is now cleared.

## 4.1.0 — 2026-12-31

### Added

- Enable `scrollIndicator` on horizontal sliders to show the visible share
  of the track. The thumb follows swipes and wraps with infinite slides.
- Choose the row position, CSS width and arrow placement with
  `scrollIndicatorPosition`, `scrollIndicatorWidth` and `scrollIndicatorArrows`.
  Each option supports responsive overrides.
- Reserve space before initialization with `slick-reserve-indicator-above`
  or `slick-reserve-indicator-below`. The indicator is off by default.

## 4.0.0 — 2026-12-03

### Breaking changes

- Use `Slick.getInstance(root)` in place of `root.slick`. The runtime property
  and its global `HTMLElement` type augmentation were removed so custom elements
  can declare and manage their own `slick` fields.
- Native DOM events use `slick:<name>`. They bubble without cancellation, and
  their `detail` is an object with named fields rather than a positional array.
  `SlickEventMap` now describes those objects. The jQuery `unslick` command
  carries a `null` breakpoint in its native event detail.
- `slick.on()` accepts one short event name and calls the handler with the detail
  object and the Slick instance as `this`. It returns an unsubscribe function.
  Native subscriptions drop jQuery-style namespaces, space-separated event
  names, and the special behavior of returning `false`.
  `off()` supports removing a handler, all handlers for a name, or all subscriptions.
- Instance subscriptions are scoped to one carousel and are removed after its
  `destroy` event.
- The jQuery bridge uses jQuery triggers for legacy names and positional
  arguments. It no longer patches `jQuery.event.special` for generic names.
- Register the jQuery bridge explicitly with `registerJQueryPlugin($)`.
  Importing the bridge has no registration side effect. Initialization reuses
  existing instances, actions apply to every initialized element and return
  the collection, and getters return the first initialized element's value.
  Unknown commands throw a `TypeError`.
- The `./full` entry was removed. Import from the package root for native
  image lazy-loading. The optional `./jquery` bridge uses the same class.
- Instance internals are private. Read state through `element`, `slides`,
  `slideCount`, `currentSlide`, `animating` and `destroyed`. Use `getOption()`
  and `setOption()` for options. Call `refresh()` and `destroy()` without
  internal lifecycle flags.
- Instances expose native method names only. The `slick*` aliases remain
  available as jQuery commands. Replace instance `getSlick()` with the
  instance itself or a lookup, `getCurrent()` with `currentSlide`,
  `unslick()` with `destroy()`, and `unslicked` with `destroyed`.
  Responsive `"unslick"` and the `unslick` event are still supported.
- Actions return the instance, including invalid calls and calls after
  destroy. `addSlide()` and `removeSlide()` no longer return success flags.
  Passing a selector or plain text to `addSlide()` throws a `TypeError`.
  Pass trusted HTML markup or nodes. Arrow options still accept selectors.
- `setOption()` takes a key and value or a partial options object. Live options
  update the current build. An update containing a structural key rebuilds
  once. The jQuery `slickSetOption` command ignores legacy refresh flags.
  Passing `on` or `signal` to `setOption()` throws a `TypeError`.
- ES2022 output requires Chrome 88, Firefox 90 or Safari 15.4 and later.
  See the browser requirements in the README.

### Added

- `Slick.init()` initializes one root or a snapshot of matching roots.
  `Slick.getOrCreateInstance()` reuses instances of the same class.
  `Slick.getInstance()` also accepts selectors.
- Typed `slick:*` listeners are available on HTML elements, `document` and
  `window` from the core entry, along with the `SlickEvent<K>` type.
- The read-only `paused` getter reports a manual pause or disabled effective
  autoplay. Hover, focus, swipe and `pauseOnOutOfView` leave it unchanged.
- The read-only `scrollable` getter reports whether the current build has
  more navigable slides than fit. It returns `false` after destroy.
- `reslick: true` makes a responsive `"unslick"` reversible. Entering the
  breakpoint fires `unslick`, restores the DOM and suspends the carousel: the
  instance stays registered with its subscriptions and breakpoint watching.
  Leaving it builds the carousel again at the remembered slide and fires
  `reInit` (`init` for a first build), then `breakpoint`. A carousel created
  inside the breakpoint starts suspended without events. Navigation and slide
  methods are no-ops while suspended; `setOption()` builds as soon as the
  options allow. The read-only `suspended` getter reports the state.
  `reslick` is ignored inside `responsive` settings.
- The `./element` entry adds a `<slick-carousel>` custom element, registered
  with `defineSlickElement(name?)`. It runs a carousel on its children while
  connected, with options from its `options` attribute (JSON) and property, and
  `reslick` on by default. It starts after the parser finishes its children, or
  near the viewport with `loading="lazy"` and `lazy-margin`. `activate()` starts
  it at once and also activates lazy `asNavFor` partners. Removing the element
  destroys the carousel; moving it keeps it. `ready` resolves with the instance
  per connection. The entry is about 1.7 KB gzipped and imports the carousel
  code when the first element starts. It imports without errors where there's no DOM.
  `slick.css` gives `slick-carousel` `display: block`.
- Pass `on` to subscribe during setup and `signal` to destroy the carousel on
  abort. Instance subscriptions also support `once` and an abort signal.
- `goTo(element)` selects the exact index of the closest managed slide,
  resolving loop clones to their originals. Foreign, nested-carousel,
  filtered-out and detached elements are ignored.
- `observeResize` defaults to `true`. Root content-width changes, window
  resizes and orientation changes share an animation-frame scheduler that
  applies responsive settings before layout. Hidden carousels lay out on
  reveal, including at the previous width. Container-only width changes apply
  `"slider"` and `"min"` breakpoints. Set the option to `false` for window-only
  handling.
- `pauseOnOutOfView` defaults to `false`. When enabled, an offscreen root or
  hidden page independently blocks autoplay. A numeric threshold clamps to
  `[0, 1]` and blocks autoplay below that visible fraction. `true` and `0`
  use any intersection. Updating the effective setting replaces its observer.
  Returning to view preserves manual, hover, focus and swipe pauses.
- A documentation site in `docs/` with live demos and the 4.0 settings, events
  and methods reference (`npm run docs:build`, `npm run docs:serve`).

### Fixes

- Keep filtered originals in order across rebuilds and restore them by identity
  on destroy, including grid cells. Preserve original inline styles and remove
  the `style` attribute if it was originally absent. Slide additions and removals
  update the retained set.
- Restore the DOM and release instance registration and resources when setup
  fails. Defer callback-driven mutations until after `init`. A destroy request
  during setup aborts it and discards queued mutations.
- Restore adopted arrow and dot state and release their listeners when controls
  are replaced or destroyed.
- Ignore mutations and navigation on a destroyed instance. Getters remain available.
- Use one shallow option merge for constructor, breakpoint and setter values.
  Ignore inherited keys, `undefined` and prototype-related keys.
- Track base and effective options separately. Breakpoint overrides and derived
  layout values stay effective only where applicable. `setOption()` and
  `play()` persist changes in the base.
- Replace the breakpoint registry when changing `responsive` without mutating
  the supplied array. A new list that turns the active breakpoint into
  `"unslick"` now unslicks the carousel instead of rebuilding it with the base
  options.
- Start autoplay intervals only when effective autoplay is enabled.
- Preserve manual autoplay pauses across carousel rebuilds.
- Send only accepted moves to linked carousels, using the destination index.
- Initialize a linked carousel at its live partner's current index, clamped
  to the new carousel's range. An explicit `initialSlide` takes precedence.
- Share attribute snapshot capture and own-option checks across internal paths.
- Keep earlier CSS completions from interrupting newer movement and fade
  transitions. Preserve JavaScript position, height and opacity queues per
  element and deliver `afterChange` events in navigation order.
- Reuse in-flight lazy image requests across refreshes and ignore stale build
  callbacks.
- Measure fractional layout widths and heights independently of CSS transforms.
- Keep keyboard focus in the carousel when a slide hides it. Use the current
  slide or the list without scrolling, and show a customizable list focus outline.
- Use standard arrow key names, ignoring modifiers and editable controls while
  preserving RTL and nested keyboard navigation.
- Generate unique pagination IDs, link dots and panels during initialization
  and rebuilds, and preserve authored slide IDs.
- Remove hidden slide descendants and clones from the tab order while preserving
  pointer interaction. Restore authored `tabindex` values when slides become
  visible and on destroy.
- Prevent `focusOnChange` from scrolling and let autoplay move focus only when
  it is already inside the carousel.
- Honor the reduced-motion preference for slide, fade and adaptive-height
  animations by default through `respectReducedMotion`.
- Use Pointer Events with capture for mouse, touch and pen. Allow native vertical
  scrolling in horizontal layouts and horizontal scrolling in vertical layouts.
  Suppress clicks after dragging and apply the dragging styles to the list. Keep
  drag, swipe and `focusOnSelect` in the owning carousel.

## 3.0.0 — 2026-12-02

First release under the new package name **`@smartimpact-it/modern-slick-carousel`**.
It replaces `@smartimpact-it/modern-slick` (2.0.0–2.0.2), which is no longer maintained.

### Highlights

- jQuery-free TypeScript port of Slick 1.8.1 behaviour, including the relevant
  fixes from upstream Slick 2.0.0/2.0.1 (for example `dir="rtl"` handling with `variableWidth`).
- Native API: `new Slick(element, options)`, typed options/events/methods, native aliases
  (`next`, `prev`, `goTo`, `getCurrent`, `pause`, `play`, `addSlide`, `removeSlide`,
  `filterSlides`, `unfilterSlides`, `getOption`, `setOption`), `element` and `slides` accessors,
  `on`/`off` helpers and bubbling `CustomEvent`s whose `detail` is `[slick, ...args]`.
- `Slick.getInstance(element)` looks up the live carousel on a root (replaces
  `$(root).slick("getSlick")`).
- Teardown restores the attributes Slick manages on slides and the root, and nested carousels
  no longer react to each other's keyboard navigation or override each other's `tabindex`.
- One shared core chunk for the `.`, `./full` and `./jquery` entries, with source maps.
- Entry points: `.` (native core), `./full` (core + legacy image lazy-loading) and `./jquery`
  (optional transitional `$.fn.slick` bridge). Stylesheets: `./slick.css`, `./slick-theme.css`
  (also available at the legacy paths `./slick/slick.css` and `./slick/slick-theme.css`).
- `slick-theme.css` uses CSS custom properties (`--slick-arrow-color`, `--slick-dot-color`,
  `--slick-dot-character`, `--slick-dot-character-active`, …) and no longer needs the icon font
  or loader GIF.
- ES modules and TypeScript declarations only (ES2020 target); no UMD/CommonJS build.

### Breaking changes compared with `@smartimpact-it/modern-slick` 2.x

- Package renamed: install `@smartimpact-it/modern-slick-carousel` and update imports.
- The general-purpose jQuery emulation (`Dom`, `$$`) is no longer part of the public API.
  Use native elements, `slick.element` and `slick.slides`.
- Strict TypeScript types for options, events and methods may surface type errors in code that
  relied on loose `any` signatures.

### Migrating from `slick-carousel`

See "Migration from Slick 1.8.1" in the README. In short: replace `$(root).slick(options)` with
`new Slick(root, options)`, keep the instance (or look it up later), call methods on it, and
listen to the same event names on the root element. The `./jquery` entry offers a temporary
bridge for code that still calls `$(root).slick(...)`.
