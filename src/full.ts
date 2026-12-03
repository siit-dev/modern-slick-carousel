import {
  Slick as CoreSlick,
  emitSlickEvent,
  type SlickOptions,
  type SlickResponsiveBlock,
} from "./slick";

export type {
  JQuerySlick,
  JQuerySlickInstance,
  JQuerySlickOptions,
  JQuerySlickResponsiveBlock,
  SlickOptions,
  SlickResponsiveBlock,
  SlickTarget,
  SlickEventMap,
  SlickDomContent,
  SlickFilter,
} from "./slick";

function fadeElement(
  element: HTMLImageElement,
  opacity: number,
  duration: number,
  easing: string,
  callback?: () => void,
): void {
  if (duration <= 0) {
    element.style.opacity = String(opacity);
    callback?.();
    return;
  }

  element.style.transition = "opacity " + duration + "ms " + easing;
  element.style.opacity = String(opacity);
  setTimeout(() => {
    element.style.transition = "";
    callback?.();
  }, duration);
}

function clearLazyAttributes(image: HTMLImageElement): void {
  for (const name of ["data-lazy", "data-srcset", "data-sizes"]) image.removeAttribute(name);
  image.classList.remove("slick-loading");
}

export class Slick extends CoreSlick {
  lazyLoad(): void {
    let loadRange: Element[], cloneRange: Element[], rangeStart: number, rangeEnd: number;
    const root = this.$slider.get(0)!;

    const loadImages = (imagesScope: Element[]) => {
      for (const scope of imagesScope) {
        for (const image of scope.querySelectorAll<HTMLImageElement>("img[data-lazy]")) {
          const imageSource = image.getAttribute("data-lazy")!;
          const imageSrcSet = image.getAttribute("data-srcset");
          const imageSizes = image.getAttribute("data-sizes") || root.getAttribute("data-sizes");
          const imageToLoad = document.createElement("img");

          imageToLoad.onload = () => {
            fadeElement(image, 0, 100, this.options.cssEase, () => {
              if (imageSrcSet) {
                image.setAttribute("srcset", imageSrcSet);
                if (imageSizes) image.setAttribute("sizes", imageSizes);
              }
              image.setAttribute("src", imageSource);
              image.style.opacity = "0";
              fadeElement(image, 1, 200, this.options.cssEase, () => clearLazyAttributes(image));
              emitSlickEvent(this.$slider, "lazyLoaded", [this, image, imageSource]);
            });
          };

          imageToLoad.onerror = () => {
            image.removeAttribute("data-lazy");
            image.classList.remove("slick-loading");
            image.classList.add("slick-lazyload-error");
            emitSlickEvent(this.$slider, "lazyLoadError", [this, image, imageSource]);
          };

          imageToLoad.src = imageSource;
        }
      }
    };

    if (this.options.centerMode === true) {
      if (this.options.infinite === true) {
        rangeStart = this.currentSlide + (this.options.slidesToShow / 2 + 1);
        rangeEnd = rangeStart + this.options.slidesToShow + 2;
      } else {
        rangeStart = Math.max(
          0,
          this.currentSlide - (this.options.slidesToShow / 2 + 1),
        );
        rangeEnd = 2 + (this.options.slidesToShow / 2 + 1) + this.currentSlide;
      }
    } else {
      rangeStart = this.options.infinite
        ? this.options.slidesToShow + this.currentSlide
        : this.currentSlide;
      rangeEnd = Math.ceil(rangeStart + this.options.slidesToShow);
      if (this.options.fade === true) {
        if (rangeStart > 0) rangeStart--;
        if (rangeEnd <= this.slideCount) rangeEnd++;
      }
    }

    loadRange = Array.from(root.querySelectorAll(".slick-slide")).slice(rangeStart, rangeEnd);

    if (this.options.lazyLoad === "anticipated") {
      let prevSlide = rangeStart - 1,
        nextSlide = rangeEnd;
      const $slides = Array.from(root.querySelectorAll(".slick-slide"));
      for (let i = 0; i < this.options.slidesToScroll; i++) {
        if (prevSlide < 0) prevSlide = this.slideCount - 1;
        const previous = $slides[prevSlide < 0 ? $slides.length + prevSlide : prevSlide];
        const next = $slides[nextSlide];
        if (previous && !loadRange.includes(previous)) loadRange.push(previous);
        if (next && !loadRange.includes(next)) loadRange.push(next);
        prevSlide--;
        nextSlide++;
      }
    }

    loadImages(loadRange);

    if (this.slideCount <= this.options.slidesToShow) {
      cloneRange = Array.from(root.querySelectorAll(".slick-slide"));
      loadImages(cloneRange);
    } else if (
      this.currentSlide >=
      this.slideCount - this.options.slidesToShow
    ) {
      cloneRange = Array.from(root.querySelectorAll(".slick-cloned"))
        .slice(0, this.options.slidesToShow);
      loadImages(cloneRange);
    } else if (this.currentSlide === 0) {
      cloneRange = Array.from(root.querySelectorAll(".slick-cloned"))
        .slice(this.options.slidesToShow * -1);
      loadImages(cloneRange);
    }
  }

  progressiveLazyLoad(tryCount = 1): void {
    const root = this.$slider.get(0)!;
    const image = root.querySelector<HTMLImageElement>("img[data-lazy]");
    if (!image) {
      emitSlickEvent(this.$slider, "allImagesLoaded", [this]);
      return;
    }

    const imageSource = image.getAttribute("data-lazy")!;
    const imageSrcSet = image.getAttribute("data-srcset");
    const imageSizes = image.getAttribute("data-sizes") || root.getAttribute("data-sizes");
    const imageToLoad = document.createElement("img");

    imageToLoad.onload = () => {
      if (imageSrcSet) {
        image.setAttribute("srcset", imageSrcSet);
        if (imageSizes) image.setAttribute("sizes", imageSizes);
      }
      image.setAttribute("src", imageSource);
      clearLazyAttributes(image);
      if (this.options.adaptiveHeight === true) this.setPosition();
      emitSlickEvent(this.$slider, "lazyLoaded", [this, image, imageSource]);
      this.progressiveLazyLoad();
    };

    imageToLoad.onerror = () => {
      if (tryCount < 3) {
        setTimeout(() => this.progressiveLazyLoad(tryCount + 1), 500);
      } else {
        image.removeAttribute("data-lazy");
        image.classList.remove("slick-loading");
        image.classList.add("slick-lazyload-error");
        emitSlickEvent(this.$slider, "lazyLoadError", [this, image, imageSource]);
        this.progressiveLazyLoad();
      }
    };

    imageToLoad.src = imageSource;
  }
}

export type SlickInstance = Slick;

export default Slick;
