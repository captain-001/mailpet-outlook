import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze, resetRateLimits } from "../api/_lib/analyze.ts";
import { selectionHash } from "../api/_lib/shared/hash.ts";
import type { AnalysisRequest, AnalysisResponse, Paragraph } from "../api/_lib/shared/contract.ts";

const paragraphs: Paragraph[] = [
  { id: "P1", text: "请组长提交初稿，本周五 17:00 前发到群里。" },
  { id: "P2", text: "另外请在 11 月 15 日前完成评分表。" },
];

async function request(overrides: Partial<AnalysisRequest> = {}): Promise<AnalysisRequest> {
  return {
    requestId: crypto.randomUUID(),
    bodyVersion: await selectionHash(paragraphs),
    selectionHash: await selectionHash(paragraphs),
    paragraphs,
    locale: "zh-CN",
    timeZone: "Asia/Shanghai",
    sentAt: "2026-11-20T09:00:00+08:00",
    ...overrides,
  };
}

const demoEnv = { MAILPET_MOCK: "1" } as const;

test("a verified demo analysis returns quoted actions with real offsets", async () => {
  resetRateLimits();
  const body = JSON.stringify(await request());
  const result = await analyze({ body, ip: "1.1.1.1", origin: null, env: { ...demoEnv } });
  assert.equal(result.status, 200);
  const response = result.body as AnalysisResponse;
  assert.equal(response.modelVersion, "mailpet-mock");
  assert.ok(response.actions.length >= 1);
  for (const action of response.actions) {
    if (action.action.check === "located") {
      const paragraph = paragraphs.find((p) => p.id === action.action.evidence!.paragraphId)!;
      const { start, end, quote } = action.action.evidence!;
      assert.equal(paragraph.text.slice(start, end), quote);
    }
  }
  assert.equal(response.classification.value, "action_required");
});

test("a tampered selectionHash is rejected before any analysis happens", async () => {
  resetRateLimits();
  const body = JSON.stringify(await request({ selectionHash: "a".repeat(64) }));
  const result = await analyze({ body, ip: "1.1.1.2", origin: null, env: { ...demoEnv } });
  assert.equal(result.status, 400);
  assert.equal((result.body as { code: string }).code, "invalid_request");
});

test("malformed JSON and unknown fields still answer with the error contract", async () => {
  resetRateLimits();
  const bad = await analyze({ body: "{not json", ip: "1.1.1.3", origin: null, env: { ...demoEnv } });
  assert.equal(bad.status, 400);
  assert.equal((bad.body as { retryable: boolean }).retryable, false);

  const missing = await analyze({ body: JSON.stringify({ requestId: crypto.randomUUID() }), ip: "1.1.1.4", origin: null, env: { ...demoEnv } });
  assert.equal(missing.status, 400);
});

test("too many paragraphs are refused with payload_too_large", async () => {
  resetRateLimits();
  const many: Paragraph[] = Array.from({ length: 31 }, (_, index) => ({ id: `P${index + 1}`, text: `第 ${index + 1} 段内容，请确认。` }));
  const body = JSON.stringify(await request({ paragraphs: many }));
  const result = await analyze({ body, ip: "1.1.1.5", origin: null, env: { ...demoEnv } });
  assert.equal(result.status, 413);
  assert.equal((result.body as { code: string }).code, "payload_too_large");
});

test("the hourly limit returns 429 with a Retry-After header", async () => {
  resetRateLimits();
  const body = JSON.stringify(await request());
  const env = { ...demoEnv, RATE_LIMIT_PER_HOUR: "2" };
  assert.equal((await analyze({ body, ip: "9.9.9.9", origin: null, env })).status, 200);
  assert.equal((await analyze({ body, ip: "9.9.9.9", origin: null, env })).status, 200);
  const blocked = await analyze({ body, ip: "9.9.9.9", origin: null, env });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers["Retry-After"]) > 0);
});

test("without a key on a non-mock deployment the API reports a retryable provider_error", async () => {
  resetRateLimits();
  const body = JSON.stringify(await request());
  const result = await analyze({ body, ip: "2.2.2.2", origin: null, env: { MAILPET_MOCK: "0" } });
  assert.equal(result.status, 502);
  assert.equal((result.body as { retryable: boolean }).retryable, true);
});
