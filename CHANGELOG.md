# Changelog

All notable changes to `@smartimpact-it/modern-slick-carousel` are documented here.
This project follows [Semantic Versioning](https://semver.org/).

## 4.0.0 (unreleased)

### Breaking changes

- The `./full` entry was removed. Import from the package root for native
  image lazy-loading. The optional `./jquery` bridge uses the same class.
- Instance internals are private. Read state through `element`, `slides`,
  `slideCount`, `currentSlide`, `animating` and `unslicked`. Use `getOption()`
  and `setOption()` for options. Call `refresh()` and `destroy()` without
  internal lifecycle flags.
- ES2022 output requires Chrome 88, Firefox 90 or Safari 15.4 and later.
  See the browser requirements in the README.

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
