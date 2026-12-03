import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(__dirname, "../..");
const defaultPort = Number(
  process.argv[2] || process.env.PLAYWRIGHT_PORT || 4173,
);

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ts": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function resolvePath(root, urlPath) {
  const requestPath = decodeURIComponent(urlPath.split("?")[0]);
  const normalized = path.normalize(requestPath).replace(/^([/\\])+/, "");
  const candidate = normalized === "" ? "index.html" : normalized;
  const filePath = path.resolve(root, candidate);
  if (!filePath.startsWith(root)) return null;
  return filePath;
}

// Streamed pages that define <slick-carousel> while the document is still loading. The
// first stops inside the element; the second stops after a complete element.
const streamedPages = {
  "/__stream/element": [
    `<slick-carousel id="streamed" options='{"speed": 0}'><div class="panel">A</div>`,
    `<div class="panel">B</div><div class="panel">C</div></slick-carousel></body></html>`,
    1500,
  ],
  "/__stream/element-early": [
    `<slick-carousel id="streamed" options='{"speed": 0}'><div class="panel">A</div>
     <div class="panel">B</div><div class="panel">C</div></slick-carousel><p>After</p>`,
    `<p>End</p></body></html>`,
    3000,
  ],
};

function streamElementPage(res, [first, rest, delay]) {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.write(`<!doctype html><html><head>
    <link rel="stylesheet" href="/slick/slick.css">
    <script>
      document.addEventListener("slick:init", () => {
        window.startedWhileLoading = document.readyState === "loading";
      }, { once: true });
      import("/dist/element.js").then((module) => {
        module.defineSlickElement();
        window.definedWhileLoading = document.readyState === "loading";
      });
    </script>
    </head><body><!-- ${" ".repeat(2048)} -->
    ${first}`);
  setTimeout(() => res.end(rest), delay);
}

export function createStaticServer(root = defaultRoot) {
  return http.createServer(async (req, res) => {
    const streamed = streamedPages[req.url || ""];
    if (streamed) {
      streamElementPage(res, streamed);
      return;
    }
    const filePath = resolvePath(root, req.url || "/");
    if (!filePath) {
      res.writeHead(403).end("Forbidden");
      return;
    }

    let targetPath = filePath;
    if (path.extname(targetPath) === "") {
      targetPath = path.join(targetPath, "index.html");
    }

    try {
      const body = await readFile(targetPath);
      const contentType =
        contentTypes[path.extname(targetPath).toLowerCase()] ||
        "application/octet-stream";
      res.writeHead(200, { "Content-Type": contentType });
      res.end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });
}

export function startStaticServer({
  root = defaultRoot,
  port = defaultPort,
  host = "127.0.0.1",
} = {}) {
  const server = createStaticServer(root);
  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startStaticServer({ root: defaultRoot, port: defaultPort }).then(() => {
    process.stdout.write(
      `Serving ${defaultRoot} on http://127.0.0.1:${defaultPort}\n`,
    );
  });
}
