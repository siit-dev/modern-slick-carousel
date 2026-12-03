import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

import { startStaticServer } from "./serve-root.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const port = Number(process.env.PLAYWRIGHT_PORT || 4173);

const benchmarkUrl = `http://127.0.0.1:${port}/test/playwright/fixtures/core-benchmark.html`;

function formatMs(value) {
  return `${value.toFixed(2)} ms`;
}

function readSizeMetrics(relativePath) {
  const absolutePath = path.resolve(root, relativePath);
  const content = fs.readFileSync(absolutePath);
  return {
    file: relativePath,
    rawBytes: content.length,
    gzipBytes: zlib.gzipSync(content).length,
  };
}

async function main() {
  const server = await startStaticServer({ root, port });
  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
    });
    await page.goto(benchmarkUrl);

    const metrics = await page.evaluate(async () => {
      const moduleUrl = `/dist/modern-slick.js?benchmark=${Date.now()}`;
      const { default: Slick } = await import(moduleUrl);

      const median = (values) => {
        const sorted = [...values].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2
          ? sorted[mid]
          : (sorted[mid - 1] + sorted[mid]) / 2;
      };

      const percentile = (values, p) => {
        const sorted = [...values].sort((a, b) => a - b);
        const index = Math.min(
          sorted.length - 1,
          Math.ceil((p / 100) * sorted.length) - 1,
        );
        return sorted[index];
      };

      const nextFrame = () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => resolve(performance.now())),
        );

      const buildSlides = (count) =>
        Array.from({ length: count }, (_, index) => {
          const slide = document.createElement("div");
          slide.className = "bench-slide";
          slide.textContent = `Slide ${index + 1}`;
          return slide;
        });

      const runScenario = async ({ slideCount, iterations, warmups }) => {
        const constructorTimes = [];
        const frameTimes = [];
        let initialized = false;
        const options = {
          slidesToShow: 3,
          slidesToScroll: 3,
          infinite: true,
          arrows: true,
          dots: true,
          speed: 0,
          waitForAnimate: false,
          on: { init: () => { initialized = true; } },
        };

        for (let run = 0; run < warmups + iterations; run += 1) {
          const root = document.createElement("div");
          root.className = "bench-root";
          const slider = document.createElement("div");
          slider.className = "bench-slider";
          buildSlides(slideCount).forEach((slide) => slider.appendChild(slide));
          root.appendChild(slider);
          document.body.appendChild(root);

          initialized = false;
          const start = performance.now();
          const instance = new Slick(slider, options);
          const afterConstructor = performance.now();
          if (!initialized || instance.destroyed) {
            throw new Error("Benchmark carousel did not initialize synchronously");
          }
          await nextFrame();
          const afterFrame = performance.now();

          if (run >= warmups) {
            constructorTimes.push(afterConstructor - start);
            frameTimes.push(afterFrame - start);
          }

          instance.destroy();
          root.remove();
        }

        return {
          slideCount,
          iterations,
          warmups,
          constructorMedianMs: median(constructorTimes),
          constructorP95Ms: percentile(constructorTimes, 95),
          frameMedianMs: median(frameTimes),
          frameP95Ms: percentile(frameTimes, 95),
        };
      };

      return {
        typical: await runScenario({
          slideCount: 10,
          iterations: 20,
          warmups: 5,
        }),
        stress: await runScenario({
          slideCount: 200,
          iterations: 20,
          warmups: 5,
        }),
      };
    });

    const sizeMetrics = [
      readSizeMetrics("dist/modern-slick.js"),
      readSizeMetrics("dist/jquery.js"),
    ];

    const summary = {
      generatedAt: new Date().toISOString(),
      sizes: sizeMetrics,
      timings: metrics,
    };

    process.stdout.write(JSON.stringify(summary, null, 2) + "\n\n");
    process.stdout.write("Core bundle sizes:\n");
    for (const metric of sizeMetrics) {
      process.stdout.write(
        `- ${metric.file}: raw ${metric.rawBytes} bytes, gzip ${metric.gzipBytes} bytes\n`,
      );
    }

    process.stdout.write("\nCore init timings:\n");
    process.stdout.write(
      `- Typical (${metrics.typical.slideCount} slides): constructor median ${formatMs(metrics.typical.constructorMedianMs)}, p95 ${formatMs(metrics.typical.constructorP95Ms)}; frame median ${formatMs(metrics.typical.frameMedianMs)}, p95 ${formatMs(metrics.typical.frameP95Ms)}\n`,
    );
    process.stdout.write(
      `- Stress (${metrics.stress.slideCount} slides): constructor median ${formatMs(metrics.stress.constructorMedianMs)}, p95 ${formatMs(metrics.stress.constructorP95Ms)}; frame median ${formatMs(metrics.stress.frameMedianMs)}, p95 ${formatMs(metrics.stress.frameP95Ms)}\n`,
    );
  } finally {
    await browser.close();
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
}

main().catch((error) => {
  process.stderr.write(String(error?.stack || error) + "\n");
  process.exitCode = 1;
});
