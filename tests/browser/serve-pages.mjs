import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";

const output = new URL("../../.output/public/", import.meta.url);
const base = "/llm-arena/";
const contentTypes = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
  ".xml": "application/xml",
  ".xsl": "application/xml",
};

// Fail at startup if the Pages artifact has not been generated.
const notFound = await readFile(new URL("404.html", output));
await readFile(new URL("index.html", output));

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://127.0.0.1");
  if (pathname === base.slice(0, -1)) {
    response.writeHead(301, { location: base }).end();
    return;
  }
  if (pathname.startsWith(base)) {
    const relative = pathname.slice(base.length);
    const name = pathname.endsWith("/") ? `${relative}index.html` : relative;
    const file = new URL(`./${name}`, output);
    try {
      const body = await readFile(file);
      response.writeHead(200, { "content-type": contentTypes[extname(name)] ?? "application/octet-stream" });
      response.end(body);
      return;
    } catch (error) {
      if (error.code === "EISDIR") {
        response.writeHead(301, { location: `${pathname}/` }).end();
        return;
      }
      if (error.code !== "ENOENT") {
        response.writeHead(500).end();
        return;
      }
    }
  }
  response.writeHead(404, { "content-type": "text/html" }).end(notFound);
}).listen(4173, "127.0.0.1");
