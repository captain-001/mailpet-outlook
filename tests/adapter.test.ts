import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import handler from "../api/analyze.ts";
import { selectionHash } from "../api/_lib/shared/hash.ts";

/**
 * The Vercel function is the only piece that cannot be exercised from the UI
 * tests, and it is the one that runs in production. These tests call the real
 * exported handler with a Node-shaped request/response.
 */

interface FakeResponse {
  status?: number;
  headers: Record<string, string>;
  body: string;
  writeHead(status: number, headers?: Record<string, string>): void;
  end(chunk?: string): void;
}

function fakeResponse(): FakeResponse {
  const response: FakeResponse = {
    headers: {},
    body: "",
    writeHead(status, headers) {
      response.status = status;
      Object.assign(response.headers, headers ?? {});
    },
    end(chunk) {
      response.body += chunk ?? "";
    },
  };
  return response;
}

function fakeRequest(options: { method: string; body?: string; headers?: Record<string, string> }): unknown {
  const stream = Readable.from(options.body ? [Buffer.from(options.body, "utf8")] : []) as Readable & {
    method: string;
    headers: Record<string, string>;
    socket: { remoteAddress: string };
  };
  stream.method = options.method;
  stream.headers = options.headers ?? {};
  stream.socket = { remoteAddress: "10.0.0.1" };
  return stream;
}

async function call(
  options: { method: string; body?: string; headers?: Record<string, string> },
): Promise<FakeResponse> {
  const response = fakeResponse();
  await handler(fakeRequest(options) as never, response as never);
  return response;
}

async function validBody(): Promise<string> {
  const paragraphs = [{ id: "P1", text: "请在 12 月 10 日之前把小组分工表发给我确认。" }];
  const hash = await selectionHash(paragraphs);
  return JSON.stringify({
    requestId: crypto.randomUUID(),
    bodyVersion: hash,
    selectionHash: hash,
    paragraphs,
    locale: "zh-CN",
    timeZone: "Asia/Shanghai",
    sentAt: "2026-12-02T01:15:00.000Z",
  });
}

test("POST with a verified body answers 200 and JSON", async () => {
  const response = await call({ method: "POST", body: await validBody(), headers: { "content-type": "application/json" } });
  assert.equal(response.status, 200);
  assert.match(response.headers["Content-Type"] ?? "", /application\/json/);
  const payload = JSON.parse(response.body) as { requestId: string; actions: unknown[] };
  assert.ok(payload.requestId);
  assert.ok(Array.isArray(payload.actions));
});

test("POST with a mismatched selection hash answers the 400 contract", async () => {
  const body = JSON.parse(await validBody()) as Record<string, unknown>;
  body.selectionHash = "0".repeat(64);
  const response = await call({ method: "POST", body: JSON.stringify(body) });
  assert.equal(response.status, 400);
  const payload = JSON.parse(response.body) as { code: string; retryable: boolean };
  assert.equal(payload.code, "invalid_request");
  assert.equal(payload.retryable, false);
});

test("a request that is not POST is refused without touching the model", async () => {
  const response = await call({ method: "GET" });
  assert.equal(response.status, 400);
  assert.equal((JSON.parse(response.body) as { code: string }).code, "invalid_request");
});

test("OPTIONS preflight answers 204 with no body", async () => {
  const response = await call({ method: "OPTIONS", headers: { origin: "https://example.com" } });
  assert.equal(response.status, 204);
  assert.equal(response.body, "");
});

test("a JSON body that is already parsed by the platform is accepted too", async () => {
  // Vercel sometimes hands over a pre-parsed `req.body` object; the adapter must
  // handle both shapes instead of assuming a stream.
  const parsed = JSON.parse(await validBody()) as Record<string, unknown>;
  const request = fakeRequest({ method: "POST" }) as Record<string, unknown>;
  request.body = parsed;
  const response = fakeResponse();
  await handler(request as never, response as never);
  assert.equal(response.status, 200);
});
