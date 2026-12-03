import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import ts from "typescript";

const dynamicImport = /\bimport\(\s*["']([^"']+)["']\s*\)/g;

/** Sum each emitted file once, as separate HTTP responses. */
function measure(entry, { followDynamic }) {
  const files = new Set([resolve(entry)]);
  let raw = 0;
  let gzip = 0;
  let brotli = 0;

  for (const file of files) {
    const content = readFileSync(file);
    raw += content.length;
    gzip += gzipSync(content, { level: 9 }).length;
    brotli += brotliCompressSync(content).length;

    const source = content.toString();
    const lazy = new Set(Array.from(source.matchAll(dynamicImport), (match) => match[1]));
    const { importedFiles } = ts.preProcessFile(source, true);
    for (const { fileName } of importedFiles) {
      if (!followDynamic && lazy.has(fileName)) continue;
      if (fileName.startsWith(".") && fileName.endsWith(".js")) {
        files.add(resolve(dirname(file), fileName));
      }
    }
  }
  return `(${files.size} JS files): raw ${raw}, gzip ${gzip}, brotli ${brotli} bytes`;
}

for (const entry of ["dist/modern-slick.js", "dist/jquery.js"]) {
  console.log(`${entry} ${measure(entry, { followDynamic: false })}`);
}
// The element entry loads the carousel code on its first activation.
console.log(`dist/element.js on load ${measure("dist/element.js", { followDynamic: false })}`);
console.log(`dist/element.js once active ${measure("dist/element.js", { followDynamic: true })}`);
