#!/usr/bin/env node
/**
 * Local development: one command starts the analysis API and the Vite dev server.
 * The browser talks to /api (proxied by Vite) exactly like it will on Vercel.
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { existsSync } from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Load .env without a dependency.
const envFile = path.join(root, ".env");
if (existsSync(envFile) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envFile);
}

const { analyze, corsHeaders } = await import("../api/_lib/analyze.ts");
const { describeMode } = await import("../api/_lib/analyze.ts");

const API_PORT = Number(process.env.MAILPET_API_PORT ?? 8788);

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

const api = createServer(async (req, res) => {
  const origin = req.headers.origin ?? null;
  const cors = corsHeaders(origin, process.env);
  const send = (status, body, headers = {}) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...cors, ...headers });
    res.end(JSON.stringify(body));
  };

  if (req.url === "/api/health") {
    send(200, { ok: true, ...describeMode(process.env) });
    return;
  }
  if (req.url !== "/api/analyze") {
    send(404, { error: "not_found" });
    return;
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  if (req.method !== "POST") {
    send(405, { error: "method_not_allowed" });
    return;
  }

  const body = await readBody(req);
  const result = await analyze({ body, ip: req.socket.remoteAddress ?? null, origin, env: process.env });
  send(result.status, result.body, result.headers);
});

api.listen(API_PORT, "127.0.0.1", () => {
  const mode = describeMode(process.env);
  console.log(`[mailpet] API http://127.0.0.1:${API_PORT}  mode=${mode.mode} model=${mode.model}`);
  if (mode.mode === "demo") {
    console.log("[mailpet] 未配置 DEEPSEEK_API_KEY（或 MAILPET_MOCK=1），当前为演示分析模式。");
  }
});

const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
const vite = spawn(process.execPath, [viteBin], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, MAILPET_API_PORT: String(API_PORT) },
});

const shutdown = () => {
  vite.kill();
  api.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
vite.on("exit", (code) => {
  api.close();
  process.exit(code ?? 0);
});
