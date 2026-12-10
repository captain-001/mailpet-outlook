/**
 * GET /api/health — lets the add-in tell the user whether real analysis is
 * available without leaking anything about the key.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { describeMode } from "./_lib/analyze.ts";

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "method_not_allowed" }));
    return;
  }
  const mode = describeMode(process.env);
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify({ ok: true, ...mode }));
}
