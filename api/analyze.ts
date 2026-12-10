/**
 * Vercel serverless entry point: POST /api/analyze
 *
 * Thin adapter: parse HTTP, delegate to the shared pipeline, map the result
 * back to HTTP. All analysis rules live in ./_lib/analyze.ts so the local dev
 * server exercises exactly the same code.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { analyze, corsHeaders, errorResult } from "./_lib/analyze.ts";

type VercelRequest = IncomingMessage & { body?: unknown };

async function readBody(req: VercelRequest): Promise<string> {
  const preParsed = req.body;
  if (typeof preParsed === "string") return preParsed;
  if (preParsed && typeof preParsed === "object") return JSON.stringify(preParsed);
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function clientIp(req: IncomingMessage): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return value?.split(",")[0]?.trim() || req.socket.remoteAddress || null;
}

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  const origin = (req.headers.origin as string | undefined) ?? null;
  const cors = corsHeaders(origin, process.env);
  const send = (result: { status: number; body: unknown; headers: Record<string, string> }) => {
    res.writeHead(result.status, { ...result.headers, ...cors });
    res.end(JSON.stringify(result.body));
  };

  if (req.method === "OPTIONS") {
    res.writeHead(204, { ...cors, "Access-Control-Max-Age": "86400" });
    res.end();
    return;
  }
  if (req.method !== "POST") {
    send(errorResult(null, "invalid_request"));
    return;
  }

  let body: string;
  try {
    body = await readBody(req);
  } catch {
    send(errorResult(null, "invalid_request"));
    return;
  }

  const result = await analyze({
    body,
    ip: clientIp(req),
    origin,
    env: process.env,
  });
  send(result);
}

export const config = { runtime: "nodejs22.x" };
