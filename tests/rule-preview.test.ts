import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRulePreview } from "../src/lib/rule-preview.ts";
import type { AnalysisRecord, RuleRecord } from "../src/lib/db.ts";
import type { Classification } from "../api/_lib/shared/contract.ts";

function analysis(mailKey: string, sender: string, ai: Classification, subject = `mail ${mailKey}`): AnalysisRecord {
  return {
    mailKey,
    savedAt: "2026-12-01T00:00:00.000Z",
    mail: { subject, senderName: sender.split("@")[0]!, senderEmail: sender, sentAt: "2026-12-01T00:00:00.000Z" },
    paragraphs: [{ id: "P1", text: "x" }],
    response: {
      requestId: "00000000-0000-4000-8000-000000000000",
      bodyVersion: "a".repeat(64),
      selectionHash: "b".repeat(64),
      modelVersion: "test",
      templateVersion: "test",
      summary: [],
      classification: { value: ai, reason: { value: null, evidence: null, check: "missing" } },
      actions: [],
    },
  };
}

const analyses = [
  analysis("m1", "ta@school.edu", "action_required"),
  analysis("m2", "ta@school.edu", "info_only"),
  analysis("m3", "ta@school.edu", "info_only"), // has a manual correction
  analysis("m4", "other@school.edu", "action_required"),
];

const reviews = new Map<string, Classification>([["m3", "needs_review"]]);
const mailTags = new Map<string, string[]>([["m1", ["t1"]], ["m2", ["t1"]]]);
const rules: RuleRecord[] = [];

test("apply preview separates changed, unchanged, manual and unmatched", () => {
  const preview = buildRulePreview({
    mode: "apply",
    scope: "sender",
    match: "ta@school.edu",
    label: "助教",
    classification: "action_required",
    analyses,
    reviews,
    mailTags,
    rules,
  });
  assert.equal(preview.rows.length, 3); // m1 m2 m3
  assert.equal(preview.changed, 1); // m2 flips info_only -> action_required
  assert.equal(preview.unchanged, 1); // m1 already action_required
  assert.equal(preview.manual, 1); // m3 is manually corrected
  assert.equal(preview.unmatched, 1); // m4

  const manualRow = preview.rows.find((row) => row.mailKey === "m3")!;
  assert.equal(manualRow.decision, "manual");
  assert.equal(manualRow.before, "needs_review");
  assert.equal(manualRow.after, "needs_review", "a manual correction must not be overwritten");
});

test("project scope only matches mails carrying the tag", () => {
  const preview = buildRulePreview({
    mode: "apply",
    scope: "project",
    match: "t1",
    label: "毕设",
    classification: "needs_review",
    analyses,
    reviews,
    mailTags,
    rules,
  });
  assert.deepEqual(
    preview.rows.map((row) => row.mailKey).sort(),
    ["m1", "m2"],
  );
  assert.equal(preview.unmatched, 2);
});

test("undo preview computes what the mail becomes once the rule is removed", () => {
  const rule: RuleRecord = {
    ruleId: "r1",
    scope: "sender",
    match: "ta@school.edu",
    label: "助教",
    classification: "action_required",
    enabled: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    hits: 2,
  };
  const preview = buildRulePreview({
    mode: "undo",
    scope: "sender",
    match: "ta@school.edu",
    label: "助教",
    classification: "action_required",
    analyses,
    reviews,
    mailTags,
    rules: [rule],
    excludeRuleId: rule.ruleId,
  });

  const m2 = preview.rows.find((row) => row.mailKey === "m2")!;
  assert.equal(m2.before, "action_required", "currently the rule decides it");
  assert.equal(m2.after, "info_only", "without the rule it falls back to the AI value");
  assert.equal(m2.decision, "change");

  const m3 = preview.rows.find((row) => row.mailKey === "m3")!;
  assert.equal(m3.decision, "manual", "manual corrections are skipped on undo too");
});

test("a higher priority project rule explains the fallback on undo", () => {
  const projectRule: RuleRecord = {
    ruleId: "r2",
    scope: "project",
    match: "t1",
    label: "毕设",
    classification: "needs_review",
    enabled: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    hits: 0,
  };
  const senderRule: RuleRecord = {
    ruleId: "r1",
    scope: "sender",
    match: "ta@school.edu",
    label: "助教",
    classification: "action_required",
    enabled: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    hits: 0,
  };
  const preview = buildRulePreview({
    mode: "undo",
    scope: "sender",
    match: "ta@school.edu",
    label: "助教",
    classification: "action_required",
    analyses,
    reviews,
    mailTags,
    rules: [senderRule, projectRule],
    excludeRuleId: "r1",
  });
  const m1 = preview.rows.find((row) => row.mailKey === "m1")!;
  assert.equal(m1.after, "needs_review", "the project rule takes over once the sender rule is gone");
});
