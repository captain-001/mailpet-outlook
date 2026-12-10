import assert from "node:assert/strict";
import { test } from "node:test";
import { findExistingTask, normalizeTitle } from "../src/lib/dedupe.ts";
import type { TaskRecord } from "../src/lib/db.ts";

function task(overrides: Partial<TaskRecord>): TaskRecord {
  return {
    taskId: "t1",
    mailKey: "m1",
    actionId: "a1",
    title: "提交初稿",
    owner: null,
    dueRaw: null,
    dueAt: null,
    duePrecision: "none",
    status: "todo",
    reminderAt: null,
    remindedAt: null,
    evidence: { paragraphId: "P1", quote: "请组长提交初稿。" },
    source: "ai",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    completedAt: null,
    ...overrides,
  };
}

test("punctuation and spacing do not hide a duplicate title", () => {
  assert.equal(normalizeTitle("提交初稿。"), normalizeTitle("提交 初稿"));
  assert.equal(normalizeTitle("Review  the draft!"), "reviewthedraft");
});

test("a re-analysis with a new action id still matches by quoted sentence", () => {
  const tasks = [task({})];
  const found = findExistingTask(tasks, "m1", {
    actionId: "a2", // new id after re-analysis
    title: "提交初稿（已编辑）",
    evidence: { paragraphId: "P1", quote: "请组长提交初稿。" },
  });
  assert.equal(found?.taskId, "t1");
});

test("an edited title still matches by title when the quote is gone", () => {
  const tasks = [task({ evidence: null })];
  const found = findExistingTask(tasks, "m1", { actionId: null, title: "提交初稿。", evidence: null });
  assert.equal(found?.taskId, "t1");
});

test("the same action in another mail is not a duplicate", () => {
  const tasks = [task({ mailKey: "m2" })];
  const found = findExistingTask(tasks, "m1", {
    actionId: "a1",
    title: "提交初稿",
    evidence: { paragraphId: "P1", quote: "请组长提交初稿。" },
  });
  assert.equal(found, null);
});

test("an unrelated action creates a new task", () => {
  const tasks = [task({})];
  const found = findExistingTask(tasks, "m1", {
    actionId: "a9",
    title: "确认组会时间",
    evidence: { paragraphId: "P2", quote: "请确认组会时间。" },
  });
  assert.equal(found, null);
});

test("a completed task still counts as existing so it is not recreated", () => {
  const tasks = [task({ status: "done" })];
  const found = findExistingTask(tasks, "m1", {
    actionId: "a2",
    title: "别的写法",
    evidence: { paragraphId: "P1", quote: "请组长提交初稿。" },
  });
  assert.equal(found?.status, "done");
});
