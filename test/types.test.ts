// Compile-only tests against the published declaration files.
import Slick, { type SlickOptions, type SlickEventMap } from "../dist/modern-slick";
import FullSlick from "../dist/full";
import { registerJQueryPlugin } from "../dist/jquery";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2)
    ? true : false;
type Assert<T extends true> = T;

declare const root: HTMLElement;
const settings = {
  rows: 0,
  slidesToShow: 2,
  responsive: [{ breakpoint: 768, settings: { slidesToShow: 1 } }],
} satisfies Partial<SlickOptions>;

const slick = new Slick(root, settings);
const count = slick.getOption("slidesToShow");
type Count = Assert<Equal<typeof count, number>>;
type Root = Assert<Equal<typeof slick.element, Element>>;
type Slides = Assert<Equal<typeof slick.slides, readonly HTMLElement[]>>;
const coreInstance = Slick.getInstance(root);
const fullInstance = FullSlick.getInstance(root);
type CoreInstance = Assert<Equal<typeof coreInstance, Slick | undefined>>;
type FullInstance = Assert<Equal<typeof fullInstance, FullSlick | undefined>>;

class CustomSlick extends FullSlick {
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

new FullSlick(root, { lazyLoad: "anticipated" })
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

// Public target type: no internal collection wrapper.
import type { SlickTarget } from "../dist/modern-slick";
type NavFor = Assert<Equal<SlickOptions["asNavFor"], SlickTarget>>;
const navTargets: SlickTarget[] = ["#thumbs", root, [root], root.children, null, undefined];
