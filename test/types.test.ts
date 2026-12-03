// Compile-only tests against the published declaration files.
import Slick, { type SlickOptions, type SlickEventMap } from "../dist/modern-slick";
import JQuerySlick, { registerJQueryPlugin } from "../dist/jquery";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2)
    ? true : false;
type Assert<T extends true> = T;

declare const root: HTMLElement;
const settings = {
  rows: 0,
  slidesToShow: 2,
  respectReducedMotion: false,
  responsive: [{ breakpoint: 768, settings: { slidesToShow: 1 } }],
} satisfies Partial<SlickOptions>;

const slick = new Slick(root, settings);
const count = slick.getOption("slidesToShow");
type Count = Assert<Equal<typeof count, number>>;
const reducedMotion = slick.getOption("respectReducedMotion");
type ReducedMotion = Assert<Equal<typeof reducedMotion, boolean>>;
type Root = Assert<Equal<typeof slick.element, Element>>;
type Slides = Assert<Equal<typeof slick.slides, readonly HTMLElement[]>>;
type SlideCount = Assert<Equal<typeof slick.slideCount, number>>;
type CurrentSlide = Assert<Equal<typeof slick.currentSlide, number>>;
type Animating = Assert<Equal<typeof slick.animating, boolean>>;
type Unslicked = Assert<Equal<typeof slick.unslicked, boolean>>;
const coreInstance = Slick.getInstance(root);
const jqueryInstance = JQuerySlick.getInstance(root);
type CoreInstance = Assert<Equal<typeof coreInstance, Slick | undefined>>;
type JQueryInstance = Assert<Equal<typeof jqueryInstance, Slick | undefined>>;

class CustomSlick extends Slick {
  customProperty = true;
}
const customInstance = CustomSlick.getInstance(root);
type CustomInstance = Assert<Equal<typeof customInstance, CustomSlick | undefined>>;

slick.setOption("slidesToShow", 3, true);
slick.slickSetOption({ arrows: false, dots: true }, true);
slick.on("afterChange", (event, instance, index) => {
  type Event = Assert<Equal<typeof event, CustomEvent<SlickEventMap["afterChange"]>>>;
  type Instance = Assert<Equal<typeof instance, Slick>>;
  type Index = Assert<Equal<typeof index, number>>;
});

new Slick(root, {
  onClone(clone, original, instance) {
    type Clone = Assert<Equal<typeof clone, HTMLElement>>;
    type Original = Assert<Equal<typeof original, HTMLElement>>;
    type Instance = Assert<Equal<typeof instance, Slick>>;
    return () => {};
  },
});

new Slick(root, { lazyLoad: "anticipated" })
  .on("lazyLoaded", (_event, _instance, image, source) => {
    type Image = Assert<Equal<typeof image, HTMLImageElement>>;
    type Source = Assert<Equal<typeof source, string>>;
  });

declare const jquery: unknown;
const registered: boolean = registerJQueryPlugin(jquery);
declare const collection: JQuery;
const current: number = collection.slick("slickCurrentSlide");

// @ts-expect-error options are not open-ended
new Slick(root, { notAnOption: true });
// @ts-expect-error slidesToShow requires a number
slick.setOption("slidesToShow", "3");
// @ts-expect-error invalid option key
slick.getOption("unknown");
// @ts-expect-error invalid responsive setting
new Slick(root, { responsive: [{ breakpoint: 768, settings: "disable" }] });
// @ts-expect-error original slide snapshot is readonly
slick.slides.push(root);
// @ts-expect-error the root is read-only
slick.element = root;
// @ts-expect-error the slide snapshot cannot be replaced
slick.slides = [root];
// @ts-expect-error slide count is read-only
slick.slideCount = 0;
// @ts-expect-error current slide is read-only
slick.currentSlide = 0;
// @ts-expect-error animation state is read-only
slick.animating = false;
// @ts-expect-error teardown state is read-only
slick.unslicked = false;
// @ts-expect-error options are internal
slick.options;
// @ts-expect-error internal layout methods are private
slick.getLeft(0);

// Public target type: no internal collection wrapper.
import type { SlickTarget } from "../dist/modern-slick";
type NavFor = Assert<Equal<SlickOptions["asNavFor"], SlickTarget>>;
const navTargets: SlickTarget[] = ["#thumbs", root, [root], root.children, null, undefined];
