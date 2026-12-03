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

export function createStaticServer(root = defaultRoot) {
  return http.createServer(async (req, res) => {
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
