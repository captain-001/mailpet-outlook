#!/usr/bin/env node
/**
 * Serve the production build locally (`npm run build && npm run preview`).
 * Useful for checking the real bundle and for a final end-to-end pass before
 * deploying to Vercel.
 */
import { createServer } from "node:http";
import { existsSync, createReadStream, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const envFile = path.join(root, ".env");
if (existsSync(envFile) && typeof process.loadEnvFile === "function") process.loadEnvFile(envFile);

if (!existsSync(dist)) {
  console.error("dist/ 不存在，请先运行 npm run build");
  process.exit(1);
}

const { analyze, corsHeaders, describeMode } = await import("../api/_lib/analyze.ts");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".xml": "text/xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const cors = corsHeaders(req.headers.origin ?? null, process.env);

  if (url.pathname === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", ...cors });
    res.end(JSON.stringify({ ok: true, ...describeMode(process.env) }));
    return;
  }
  if (url.pathname === "/api/analyze" && req.method === "POST") {
    const body = await readBody(req);
    const result = await analyze({ body, ip: req.socket.remoteAddress ?? null, origin: req.headers.origin ?? null, env: process.env });
    res.writeHead(result.status, { ...result.headers, ...cors });
    res.end(JSON.stringify(result.body));
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "not_found" }));
    return;
  }

  let filePath = path.join(dist, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname));
  if (!filePath.startsWith(dist)) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) filePath = path.join(dist, "index.html");

  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": MIME[ext] ?? "application/octet-stream" });
  createReadStream(filePath).pipe(res);
});

const port = Number(process.env.PORT ?? 4173);
// Containers and PaaS hosts need 0.0.0.0; local preview should stay on loopback.
const host = process.env.MAILPET_HOST ?? "127.0.0.1";
server.listen(port, host, () => {
  const mode = describeMode(process.env);
  console.log(`[mailpet] preview http://${host}:${port}  mode=${mode.mode}`);
});
