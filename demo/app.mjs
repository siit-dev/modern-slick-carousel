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
  const sliders = root.querySelectorAll(".slider");

  events.forEach((name) => {
    sliders.forEach((el) => {
      el.addEventListener(name, (ev) => {
        const detail = ev.detail || [];
        const extras = Array.prototype.slice.call(detail, 1).filter((value) => {
          return (
            value == null ||
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean"
          );
        });
        const label =
          (el.className.split(" ")[0] || "").replace(/slider/, "").trim() ||
          el.className;
        appendLog(
          root,
          "[" +
            label +
            "] " +
            name +
            (extras.length ? " " + JSON.stringify(extras) : ""),
        );
      });
    });
  });

  const make = (selector, options) => {
    const elements = root.querySelectorAll(selector);
    return Array.from(elements, (el) => new SlickCtor(el, options));
  };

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
