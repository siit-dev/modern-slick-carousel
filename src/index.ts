/**
 * modern-slick — public entry point.
 *
 * Provides:
 *  - Default export: the `Slick` class (modern usage: `new Slick(el, opts)`).
 *  - Named exports include `Slick`, options and event types, and the
 *    jQuery compatibility types.
 */

export {
  type JQuerySlick,
  type JQuerySlickInstance,
  type JQuerySlickOptions,
  type JQuerySlickResponsiveBlock,
  Slick,
  type SlickEvent,
  type SlickEventMap,
  type SlickDomContent,
  type SlickFilter,
  type SlickOptions,
  type SlickResponsiveBlock,
  type SlickTarget,
  type SlickInstance,
} from "./slick";

import { Slick } from "./slick";
export default Slick;
