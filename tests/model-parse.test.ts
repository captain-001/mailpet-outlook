import assert from "node:assert/strict";
import { test } from "node:test";
import { parseModelJson } from "../api/_lib/model.ts";
import { buildMessages } from "../api/_lib/prompt.ts";
import type { AnalysisRequest } from "../api/_lib/shared/contract.ts";

const request: AnalysisRequest = {
  requestId: "5f1c2f9e-8a4b-4f0e-9c2a-1b6d3e7f9a10",
  bodyVersion: "a".repeat(64),
  selectionHash: "b".repeat(64),
  paragraphs: [{ id: "P1", text: "请在周五前提交。" }],
  locale: "zh-CN",
  timeZone: "Asia/Shanghai",
  sentAt: "2026-12-02T01:15:00.000Z",
};

test("a fenced JSON block is unwrapped", () => {
  assert.deepEqual(parseModelJson('```json\n{"classification":{"value":"info_only"}}\n```'), {
    classification: { value: "info_only" },
  });
});

test("prose around the object is tolerated", () => {
  assert.deepEqual(parseModelJson('好的，结果如下：{"summary":[],"actions":[]} 以上。'), {
    summary: [],
    actions: [],
  });
});

test("empty or hopeless output fails with a safe, bounded detail", () => {
  assert.throws(
    () => parseModelJson("   "),
    (error: unknown) => {
      const modelError = error as { message?: string; detail?: string };
      assert.equal(modelError.message, "模型输出不是合法 JSON");
      assert.match(modelError.detail ?? "", /输出 \d+ 字符/);
      return true;
    },
  );
});

test("the corrective attempt adds exactly one instruction message", () => {
  const normal = buildMessages(request);
  const corrective = buildMessages(request, true);
  assert.equal(normal.length, 2);
  assert.equal(corrective.length, 3);
  assert.match(corrective[2]!.content, /JSON/);
  assert.match(corrective[2]!.content, /上一次/);
});
