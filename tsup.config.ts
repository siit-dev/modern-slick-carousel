import { defineConfig } from "tsup";

export default defineConfig({
  entry: { "modern-slick": "src/index.ts", jquery: "src/jquery.ts", element: "src/element.ts" },
  format: ["esm"],
  splitting: true,
  dts: true,
  sourcemap: true,
  minify: true,
  target: "es2022",
  platform: "browser",
  clean: true,
  banner: {
    js: "/*! Modern Slick Carousel | MIT License | Based on Slick by Ken Wheeler — https://github.com/kenwheeler/slick */",
  },
});
