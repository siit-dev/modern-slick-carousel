import Slick from "../dist/modern-slick.js";

const events = [
  "init",
  "beforeChange",
  "afterChange",
  "swipe",
  "breakpoint",
  "lazyLoaded",
];

function appendLog(root, line) {
  const log = root.getElementById("log");
  if (!log) return;
  log.textContent += line + "\n";
  log.scrollTop = log.scrollHeight;
}

export function initDemo(root = document, SlickCtor = Slick) {
  const on = Object.fromEntries(events.map((name) => [
    name,
    ({ slick, image, ...detail }) => {
      const { className } = slick.element;
      const label = className.split(" ")[0].replace(/slider/, "").trim() || className;
      const payload = Object.keys(detail).length ? " " + JSON.stringify(detail) : "";
      appendLog(root, `[${label}] ${name}${payload}`);
    },
  ]));

  const make = (selector, options) =>
    SlickCtor.init(root === document ? selector : root.querySelectorAll(selector), { ...options, on });

  make(".vertical-center-4", {
    dots: true,
    vertical: true,
    verticalSwiping: true,
    centerMode: true,
    slidesToShow: 4,
    slidesToScroll: 2,
  });
  make(".vertical-center-3", {
    dots: true,
    vertical: true,
    verticalSwiping: true,
    centerMode: true,
    slidesToShow: 3,
    slidesToScroll: 3,
  });
  make(".vertical-center-2", {
    dots: true,
    vertical: true,
    verticalSwiping: true,
    centerMode: true,
    slidesToShow: 2,
    slidesToScroll: 2,
  });
  make(".vertical-center", {
    dots: true,
    vertical: true,
    verticalSwiping: true,
    centerMode: true,
  });
  make(".vertical", {
    dots: true,
    vertical: true,
    verticalSwiping: true,
    slidesToShow: 3,
    slidesToScroll: 3,
  });
  make(".indicator-example", {
    infinite: false,
    slidesToShow: 2,
    scrollIndicator: true,
    scrollIndicatorPosition: "above",
    scrollIndicatorWidth: "min(100%, var(--controls-width, 24rem))",
    scrollIndicatorArrows: "around",
  });
  make(".regular", {
    dots: true,
    infinite: true,
    slidesToShow: 3,
    slidesToScroll: 3,
  });
  make(".center", {
    dots: true,
    infinite: true,
    centerMode: true,
    slidesToShow: 5,
    slidesToScroll: 3,
  });
  make(".variable", { dots: true, infinite: true, variableWidth: true });
  make(".lazy", { lazyLoad: "ondemand", infinite: true });

  appendLog(
    root,
    "All carousels initialised — native ESM build, no jQuery on the page.",
  );
}

if (typeof document !== "undefined") {
  initDemo();
}

export default Slick;
