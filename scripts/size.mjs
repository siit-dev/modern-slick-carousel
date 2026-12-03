import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import ts from "typescript";

for (const entry of ["dist/modern-slick.js", "dist/jquery.js"]) {
  const files = new Set([resolve(entry)]);
  let raw = 0;
  let gzip = 0;
  let brotli = 0;

  // Sum each emitted file once per entry, as separate HTTP responses.
  for (const file of files) {
    const content = readFileSync(file);
    raw += content.length;
    gzip += gzipSync(content, { level: 9 }).length;
    brotli += brotliCompressSync(content).length;

    const { importedFiles } = ts.preProcessFile(content.toString(), true);
    for (const { fileName } of importedFiles) {
      if (fileName.startsWith(".") && fileName.endsWith(".js")) {
        files.add(resolve(dirname(file), fileName));
      }
    }
  }

  console.log(`${entry} (${files.size} JS files): raw ${raw}, gzip ${gzip}, brotli ${brotli} bytes`);
}
