import assert from "node:assert/strict";
import { test } from "node:test";
import { analysisRequestSchema, type Paragraph } from "../api/_lib/shared/contract.ts";
import { canonicalSelection, selectionHash } from "../api/_lib/shared/hash.ts";
import { verifyField, verifyOutput, occurrences } from "../api/_lib/verify.ts";

const paragraphs: Paragraph[] = [
  { id: "P1", text: "请组长提交初稿。" },
  { id: "P2", text: "本周五下午五点前发到群里。" },
];

test("selection serialization has no extra whitespace and keeps paragraph order", () => {
  assert.equal(canonicalSelection(paragraphs), '[["P1","请组长提交初稿。"],["P2","本周五下午五点前发到群里。"]]');
});

test("selectionHash is a stable SHA-256 hex digest", async () => {
  const first = await selectionHash(paragraphs);
  const second = await selectionHash([...paragraphs]);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.equal(first, second);
  const other = await selectionHash([{ id: "P1", text: "请组长提交初稿！" }]);
  assert.notEqual(first, other);
});

test("a quote that appears exactly once is located with UTF-16 offsets", () => {
  const field = verifyField({ value: "提交初稿", evidence: { paragraphId: "P1", quote: "提交初稿" } }, paragraphs);
  assert.equal(field.check, "located");
  assert.deepEqual(field.evidence, { paragraphId: "P1", quote: "提交初稿", start: 3, end: 7 });
});

test("offsets count UTF-16 units, so an emoji before the quote shifts by two", () => {
  const text = "😀 请提交";
  const field = verifyField({ value: "提交", evidence: { paragraphId: "P1", quote: "提交" } }, [{ id: "P1", text }]);
  assert.equal(field.check, "located");
  assert.equal(field.evidence?.start, text.indexOf("提交"));
  assert.equal(text.slice(field.evidence!.start, field.evidence!.end), "提交");
});

test("missing value is missing, empty quote or unknown paragraph is unverified", () => {
  assert.equal(verifyField({ value: null, evidence: null }, paragraphs).check, "missing");
  assert.equal(verifyField({ value: "提交初稿", evidence: { paragraphId: "P1", quote: "" } }, paragraphs).check, "unverified");
  assert.equal(verifyField({ value: "提交初稿", evidence: { paragraphId: "P9", quote: "提交初稿" } }, paragraphs).check, "unverified");
  assert.equal(verifyField({ value: "交初", evidence: { paragraphId: "P1", quote: "交初" } }, paragraphs).check, "located");
});

test("a duplicated quote is never highlighted", () => {
  const repeated = [{ id: "P1", text: "请提交初稿，提交初稿后回复我。" }];
  assert.equal(occurrences(repeated[0]!.text, "提交初稿"), 2);
  const field = verifyField({ value: "提交初稿", evidence: { paragraphId: "P1", quote: "提交初稿" } }, repeated);
  assert.equal(field.check, "unverified");
  assert.equal(field.evidence, null);
});

test("verifyOutput keeps text but drops unlocatable evidence, and invents nothing", () => {
  const output = verifyOutput(
    {
      summary: [{ text: { value: "关于初稿", evidence: { paragraphId: "P1", quote: "请组长提交初稿。" } } }],
      classification: { value: "action_required", reason: { value: "有明确动作", evidence: { paragraphId: "P1", quote: "请组长提交初稿。" } } },
      actions: [
        {
          action: { value: "提交初稿", evidence: { paragraphId: "P1", quote: "提交初稿" } },
          owner: { value: "组长", evidence: { paragraphId: "P1", quote: "组长" } },
          dueRaw: { value: null, evidence: null },
        },
        {
          action: { value: "不存在", evidence: { paragraphId: "P1", quote: "这句话不在邮件里" } },
          owner: { value: null, evidence: null },
          dueRaw: { value: null, evidence: null },
        },
      ],
    },
    paragraphs,
  );
  assert.equal(output.actions.length, 2);
  assert.equal(output.actions[0]!.action.check, "located");
  assert.equal(output.actions[0]!.owner.check, "located");
  assert.equal(output.actions[0]!.dueRaw.check, "missing");
  assert.equal(output.actions[1]!.action.check, "unverified");
  assert.equal(output.actions[1]!.action.value, "不存在");
});

test("an unknown classification degrades to needs_review instead of being trusted", () => {
  const output = verifyOutput(
    { classification: { value: "spam", reason: { value: null, evidence: null } }, summary: [], actions: [] },
    paragraphs,
  );
  assert.equal(output.classification.value, "needs_review");
});

test("the request schema rejects a bad hash and accepts a well-formed request", async () => {
  const request = {
    requestId: crypto.randomUUID(),
    bodyVersion: await selectionHash(paragraphs),
    selectionHash: await selectionHash(paragraphs),
    paragraphs,
    locale: "zh-CN",
    timeZone: "Asia/Shanghai",
    sentAt: "2026-11-25T09:00:00+08:00",
  };
  assert.equal(analysisRequestSchema.safeParse(request).success, true);
  assert.equal(analysisRequestSchema.safeParse({ ...request, selectionHash: "nope" }).success, false);
  assert.equal(analysisRequestSchema.safeParse({ ...request, paragraphs: [] }).success, false);
});
