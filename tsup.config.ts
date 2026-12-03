import { defineConfig } from "tsup";

export default defineConfig({
  entry: { "modern-slick": "src/index.ts", full: "src/full.ts", jquery: "src/jquery.ts" },
  format: ["esm"],
  splitting: true,
  dts: true,
  sourcemap: true,
  minify: true,
  target: "es2020",
  treeshake: true,
  clean: true,
  banner: {
    js: "/*! @smartimpact-it/modern-slick-carousel | MIT License | Based on Slick by Ken Wheeler — https://github.com/kenwheeler/slick */",
  },
});
