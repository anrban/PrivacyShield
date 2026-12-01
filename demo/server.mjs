import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)));
const port = Number(process.env.PORT ?? 4175);
const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/demo.css", ["demo.css", "text/css; charset=utf-8"]],
  ["/demo.js", ["demo.js", "text/javascript; charset=utf-8"]],
]);

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (request.method !== "GET") {
    response.writeHead(405, {
      "content-type": "text/plain; charset=utf-8",
      allow: "GET",
      "cache-control": "no-store",
    });
    response.end("This mock server only accepts GET requests.");
    return;
  }

  if (url.pathname === "/mock-response") {
    sendJson(response, { message: "Synthetic mock approved locally." });
    return;
  }

  const asset = assets.get(url.pathname);
  if (!asset) {
    response.writeHead(404, { "cache-control": "no-store" });
    response.end("Not found");
    return;
  }

  try {
    const [fileName, contentType] = asset;
    const content = await readFile(resolve(root, fileName));
    response.writeHead(200, {
      "content-type": contentType,
      "cache-control": "no-store",
      "content-security-policy":
        "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    response.end(content);
  } catch {
    response.writeHead(500, { "cache-control": "no-store" });
    response.end("Local demo asset could not be read.");
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`PrivacyShield synthetic demo: http://localhost:${port}`);
  console.log(
    "The mock serves static content and never accepts prompt bodies.",
  );
});

function sendJson(response, payload) {
  response.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}
