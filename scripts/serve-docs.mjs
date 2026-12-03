import { fileURLToPath } from "node:url";
import { startStaticServer } from "../test/playwright/serve-root.mjs";

const server = await startStaticServer({
  root: fileURLToPath(new URL("../_site", import.meta.url)),
  port: Number(process.argv[2] || process.env.DOCS_PORT || 4174),
});

console.log(`Serving docs at http://127.0.0.1:${server.address().port}/`);
