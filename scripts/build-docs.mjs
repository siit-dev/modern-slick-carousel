import { access, copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = path.join(root, "dist");
const site = path.join(root, "_site");
const lib = path.join(site, "lib");

try {
  await access(path.join(dist, "modern-slick.js"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  console.error("Missing dist/modern-slick.js. Run npm run docs:build to build the package and site.");
  process.exit(1);
}

await rm(site, { recursive: true, force: true });
await cp(path.join(root, "docs"), site, { recursive: true });
await mkdir(lib);

const bundles = (await readdir(dist)).filter((file) => file.endsWith(".js") || file.endsWith(".js.map"));
await Promise.all([
  ...bundles.map((file) => copyFile(path.join(dist, file), path.join(lib, file))),
  ...["slick.css", "slick-theme.css"].map((file) => copyFile(path.join(root, "slick", file), path.join(lib, file))),
]);

const { version } = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const index = path.join(site, "index.html");
const html = await readFile(index, "utf8");
// Pre-releases are published under the `next` dist-tag.
const installSpec = "@smartimpact-it/modern-slick-carousel" + (version.includes("-") ? "@next" : "");
await writeFile(index, html.replaceAll("{{version}}", version).replaceAll("{{installSpec}}", installSpec));

console.log(`Built documentation for v${version} in _site/`);
