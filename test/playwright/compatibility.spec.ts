import { expect, test, type Locator } from "@playwright/test";

const fixture = "/test/playwright/fixtures/compatibility.html";

async function readNavigation(root: Locator, useTransform: boolean) {
  return root.evaluate(async (root, useTransform) => {
    const { default: Slick } = await import("/dist/modern-slick.js");
    const slick = Slick.getInstance(root)!;
    const track = root.querySelector(".slick-track")!;
    const style = getComputedStyle(track);
    const current = track.querySelectorAll(":scope > .slick-current");
    const active = track.querySelectorAll(":scope > .slick-active");
    return {
      index: slick.currentSlide,
      animating: slick.animating,
      offset: useTransform ? new DOMMatrixReadOnly(style.transform).m41 : parseFloat(style.left),
      current: Array.from(current, slide => slide.getAttribute("data-slick-index")),
      active: Array.from(active, slide => slide.getAttribute("data-slick-index")),
      changes: root.getAttribute("data-changes"),
    };
  }, useTransform);
}

for (const useCSS of [true, false]) {
  test(`rapid navigation settles on the last request (${useCSS ? "CSS" : "JS"})`, async ({ page }) => {
    await page.goto(fixture);
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(60_000);
    const root = page.locator("#navigation");
    const started = await root.evaluate(async (root: HTMLElement, useCSS) => {
      const { default: Slick } = await import("/dist/modern-slick.js");
      const slick = new Slick(root, {
        rows: 0, infinite: false, waitForAnimate: false, speed: 120,
        useCSS, useTransform: useCSS,
      });
      const changes: number[] = [];
      root.addEventListener("slick:afterChange", event => {
        changes.push(event.detail.currentSlide);
        root.setAttribute("data-changes", changes.join(","));
      });
      slick.next();
      slick.next();
      slick.prev();
      slick.goTo(3);
      return slick.animating;
    }, useCSS);
    expect(started).toBe(true);

    // Let even the serial JS queue finish, then check for late completions.
    await page.clock.runFor(600);
    const settled = {
      index: 3, animating: false, offset: -1080,
      current: ["3"], active: ["3"], changes: "1,2,1,3",
    };
    // The virtual clock runs Slick's timers. CSS still renders on the browser clock.
    await expect.poll(() => readNavigation(root, useCSS)).toEqual(settled);
    await page.clock.runFor(600);
    expect(await readNavigation(root, useCSS)).toEqual(settled);
  });
}

test("destroy stops JS animations, events, and writes to detached elements", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  await page.goto(fixture);
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(60_000);
  const root = page.locator("#navigation");
  await root.evaluate(async root => {
    const { default: Slick } = await import("/dist/modern-slick.js");
    const slick = new Slick(root, {
      rows: 0, infinite: false, useCSS: false, useTransform: false,
      waitForAnimate: false, speed: 200,
    });
    slick.next();
    slick.next();
  });
  await page.clock.runFor(64);
  expect((await readNavigation(root, false)).animating).toBe(true);
  await root.evaluate(async root => {
    const { default: Slick } = await import("/dist/modern-slick.js");
    const slick = Slick.getInstance(root)!;
    const elements = [root.querySelector(".slick-track")!, ...root.querySelectorAll(".slick-slide")];
    slick.destroy();
    const styles = () => JSON.stringify(elements.map(element => element.getAttribute("style")));
    root.setAttribute("data-stable-styles", styles());
    const observer = new MutationObserver(() => root.setAttribute("data-style-change", "true"));
    for (const element of elements) {
      observer.observe(element, { attributeFilter: ["style"] });
    }
    for (const event of ["beforeChange", "afterChange", "setPosition", "destroy", "reInit"]) {
      root.addEventListener(`slick:${event}`, () => root.setAttribute("data-late-event", event));
    }
    // Sample the retained track and slides after both queued animations would have ended.
    setTimeout(() => root.setAttribute("data-final-styles", styles()), 600);
  });
  await page.clock.runFor(600);
  expect(await root.getAttribute("data-final-styles")).toBe(await root.getAttribute("data-stable-styles"));
  expect(await root.getAttribute("data-late-event")).toBeNull();
  expect(await root.getAttribute("data-style-change")).toBeNull();
  await expect(root.locator(".slick-list")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("add and remove slides while JS navigation is running", async ({ page }) => {
  await page.goto(fixture);
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(60_000);
  const root = page.locator("#navigation");
  const during = await root.evaluate(async (root: HTMLElement) => {
    const { default: Slick } = await import("/dist/modern-slick.js");
    const slick = new Slick(root, {
      rows: 0, infinite: false, useCSS: false, useTransform: false, speed: 200,
    });
    root.addEventListener("slick:afterChange", event => {
      root.setAttribute("data-changes", String(event.detail.currentSlide));
    });
    slick.next();
    const beforeAdd = slick.animating;
    slick.addSlide("<div>E</div>");
    const afterAdd = slick.slideCount;
    const beforeRemove = slick.animating;
    slick.removeSlide(3);
    return { beforeAdd, afterAdd, beforeRemove };
  });
  expect(during).toEqual({ beforeAdd: true, afterAdd: 5, beforeRemove: true });

  await page.clock.runFor(400);
  await expect(root.locator(".slick-slide")).toHaveText(["A", "B", "C", "E"]);
  expect(await readNavigation(root, false)).toEqual({
    index: 1, animating: false, offset: -360,
    current: ["1"], active: ["1"], changes: "1",
  });
});

test("arrow keys inside a nested carousel move only the inner carousel", async ({ page }) => {
  await page.goto(fixture);
  await page.locator("#inner-button").focus();
  await page.keyboard.press("ArrowRight");
  const current = (root: string) => page.locator(`${root} > .slick-list > .slick-track > .slick-current`);
  await expect(current("#inner")).toHaveAttribute("data-slick-index", "1");
  await expect(current("#outer")).toHaveAttribute("data-slick-index", "0");

  await expect(page.locator("#inner > .slick-list")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(current("#inner")).toHaveAttribute("data-slick-index", "0");
  await expect(current("#outer")).toHaveAttribute("data-slick-index", "0");
});

for (const teardown of ["destroy", "unslick"] as const) {
  test(`${teardown} restores the plain carousel's original outerHTML`, async ({ page }) => {
    await page.goto(fixture);
    const state = await page.locator("#restoration").evaluate(async (root, teardown) => {
      const { default: Slick } = await import("/dist/modern-slick.js");
      const before = root.outerHTML;
      const slick = new Slick(root, {
        rows: 0, rtl: true, vertical: true, dots: true, speed: 0,
      });
      slick.next();
      const controls = root.querySelectorAll(".slick-arrow, .slick-dots").length;
      const direction = root.getAttribute("dir");
      if (teardown === "unslick") {
        const { registerJQueryPlugin } = await import("/dist/jquery.js");
        const $ = Object.assign(() => ({ trigger() {} }), {
          fn: { slick: undefined as ((command: string) => unknown) | undefined },
        });
        registerJQueryPlugin($);
        $.fn.slick!.call([root], "unslick");
      } else {
        slick.destroy();
      }
      return { before, after: root.outerHTML, controls, direction };
    }, teardown);
    expect(state.controls).toBe(3);
    expect(state.direction).toBe("rtl");
    expect(state.after).toBe(state.before);
  });
}

for (const variableWidth of [false, true]) {
  for (const useCSS of [true, false]) {
    test(`RTL ${variableWidth ? "variable" : "fixed"} width aligns after ${useCSS ? "CSS" : "JS"} navigation`, async ({ page }) => {
      await page.goto(fixture);
      const root = page.locator("#rtl");
      const expectedOffset = variableWidth ? 110 : 360;
      await root.evaluate(async (root, { variableWidth, useCSS }) => {
        const { default: Slick } = await import("/dist/modern-slick.js");
        if (variableWidth) {
          [110, 175, 140].forEach((width, index) => {
            (root.children[index] as HTMLElement).style.width = width + "px";
          });
        }
        const slick = new Slick(root, {
          rows: 0, rtl: true, infinite: false, variableWidth, useCSS,
          useTransform: useCSS, speed: 100,
        });
        root.addEventListener("slick:afterChange", () => root.setAttribute("data-changes", "1"), { once: true });
        slick.next();
      }, { variableWidth, useCSS });

      await expect(root).toHaveAttribute("dir", "rtl");
      await expect.poll(() => readNavigation(root, useCSS)).toMatchObject({
        index: 1, animating: false,
        current: ["1"], active: ["1"], changes: "1",
      });
      // Slick rounds track positions with Math.ceil, so sub-pixel layout
      // (seen in WebKit under parallel load) can shift the result by 1px.
      const { offset } = await readNavigation(root, useCSS);
      expect(Math.abs(offset - expectedOffset)).toBeLessThanOrEqual(1);
      const rightEdgeDifference = await root.evaluate(root => {
        const list = root.querySelector(".slick-list")!;
        const slide = list.querySelector(".slick-current")!;
        return Math.abs(list.getBoundingClientRect().right - slide.getBoundingClientRect().right);
      });
      expect(rightEdgeDifference).toBeLessThanOrEqual(1);
    });
  }
}

for (const { initialCount, infinite } of [
  { initialCount: 1, infinite: true },
  { initialCount: 2, infinite: false },
]) {
  test(`center mode fills the list (${initialCount} to start, ${infinite ? "infinite" : "finite"}) and restores three columns after addSlide`, async ({ page }) => {
    await page.goto(fixture);
    const states = await page.locator("#navigation").evaluate(async (root, { initialCount, infinite }) => {
      const { default: Slick } = await import("/dist/modern-slick.js");
      for (const slide of Array.from(root.children).slice(initialCount)) slide.remove();
      const first = root.firstElementChild as HTMLElement;
      first.style.height = "60px";
      const slick = new Slick(root, {
        rows: 0, centerMode: true, centerPadding: "30px", slidesToShow: 3,
        infinite, adaptiveHeight: initialCount === 1, speed: 0,
      });
      const measure = () => {
        const list = root.querySelector<HTMLElement>(".slick-list")!;
        const { left, right } = list.getBoundingClientRect();
        const style = getComputedStyle(list);
        const contentLeft = left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
        const contentRight = right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
        const slides = root.querySelectorAll(".slick-slide:not(.slick-cloned)");
        const rects = Array.from(slides, slide => slide.getBoundingClientRect());
        return {
          contentWidth: contentRight - contentLeft,
          widths: rects.map(rect => rect.width),
          leadingGap: rects[0].left - contentLeft,
          trailingGap: contentRight - rects[rects.length - 1].right,
          option: slick.getOption("slidesToShow"),
          inlineHeight: list.style.height,
        };
      };

      const states = [measure()];
      for (let count = initialCount; count < 4; count++) {
        slick.addSlide("<div>Added slide</div>");
        states.push(measure());
      }
      return states;
    }, { initialCount, infinite });

    for (const [index, state] of states.entries()) {
      const count = initialCount + index;
      expect(state.widths).toHaveLength(count);
      expect(state.option).toBe(3);
      for (const width of state.widths) {
        expect(Math.abs(width - state.contentWidth / Math.min(count, 3))).toBeLessThanOrEqual(1);
      }
      expect(state.inlineHeight).toBe(count === 1 ? "60px" : "");
      if (count <= 3) {
        expect(Math.abs(state.leadingGap)).toBeLessThanOrEqual(1);
        expect(Math.abs(state.trailingGap)).toBeLessThanOrEqual(1);
      }
    }
  });
}

test("vertical center mode fits two slides in the list content height", async ({ page }) => {
  await page.goto(fixture);
  const state = await page.locator("#adaptive").evaluate(async root => {
    const { default: Slick } = await import("/dist/modern-slick.js");
    for (const slide of Array.from(root.children)) (slide as HTMLElement).style.height = "60px";
    new Slick(root, {
      rows: 0, vertical: true, centerMode: true, centerPadding: "30px",
      slidesToShow: 3, infinite: true, speed: 0,
    });
    const list = root.querySelector<HTMLElement>(".slick-list")!;
    const { top, bottom } = list.getBoundingClientRect();
    const style = getComputedStyle(list);
    const slides = root.querySelectorAll(".slick-slide");
    const first = slides[0].getBoundingClientRect();
    const last = slides[1].getBoundingClientRect();
    const contentTop = top + parseFloat(style.paddingTop);
    const contentBottom = bottom - parseFloat(style.paddingBottom);
    return {
      listHeight: contentBottom - contentTop,
      slideHeight: first.height,
      leadingGap: first.top - contentTop,
      trailingGap: contentBottom - last.bottom,
    };
  });
  expect(Math.abs(state.listHeight - state.slideHeight * 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(state.leadingGap)).toBeLessThanOrEqual(1);
  expect(Math.abs(state.trailingGap)).toBeLessThanOrEqual(1);
});

test("CSS adaptive height reaches the content-box target with list padding and borders", async ({ page }) => {
  await page.goto(fixture);
  const root = page.locator("#adaptive");
  const initialHeight = await root.evaluate(async root => {
    const { default: Slick } = await import("/dist/modern-slick.js");
    const slick = new Slick(root, {
      rows: 0, infinite: false, adaptiveHeight: true, useCSS: true, speed: 100,
    });
    const list = root.querySelector<HTMLElement>(".slick-list")!;
    Object.assign(list.style, {
      boxSizing: "content-box", padding: "15px 0", border: "5px solid transparent",
    });
    slick.setPosition();
    const height = list.getBoundingClientRect().height;
    slick.next();
    return height;
  });

  expect(initialHeight).toBeCloseTo(120, 0);
  const list = root.locator(".slick-list");
  await expect.poll(() => list.evaluate(list => list.getBoundingClientRect().height)).toBeCloseTo(220, 0);
});

test("looped custom elements connect independently and clones disconnect on destroy", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  await page.goto(fixture);
  const result = await page.evaluate(async () => {
    const { default: Slick } = await import("/dist/modern-slick.js");
    class SlideComponent extends HTMLElement {
      connects = 0;
      disconnects = 0;

      connectedCallback() {
        this.connects++;
        this.setAttribute("data-ready", "true");
      }

      disconnectedCallback() {
        this.disconnects++;
      }
    }
    customElements.define("slide-component", SlideComponent);
    const root = document.createElement("section");
    root.className = "carousel";
    root.innerHTML = "<div><slide-component>A</slide-component></div><div><slide-component>B</slide-component></div>";
    const originals = Array.from(root.querySelectorAll<SlideComponent>("slide-component"));
    // Build the track before attaching the root to isolate each element's first connection.
    const slick = new Slick(root, { rows: 0, infinite: true, speed: 0 });
    document.body.append(root);
    slick.setPosition();
    const clones = Array.from(root.querySelectorAll<SlideComponent>(".slick-cloned slide-component"));
    const connectedOnce = (element: SlideComponent) =>
      element.isConnected && element.connects === 1 && element.disconnects === 0 &&
      element.getAttribute("data-ready") === "true";
    const initiallyConnected = originals.every(connectedOnce) && clones.every(connectedOnce);

    slick.destroy();
    return {
      cloneCount: clones.length,
      initiallyConnected,
      clonesDisconnected: clones.every(element =>
        !element.isConnected && element.connects === element.disconnects),
      originalsStillConnected: originals.every(element =>
        root.contains(element) && element.isConnected && element.connects === element.disconnects + 1),
    };
  });
  expect(result).toEqual({
    cloneCount: 3, initiallyConnected: true, clonesDisconnected: true, originalsStillConnected: true,
  });
  expect(errors).toEqual([]);
});
