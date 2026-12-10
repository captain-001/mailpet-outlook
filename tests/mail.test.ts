import assert from "node:assert/strict";
import { test } from "node:test";
import { clampParagraphs, parseMailBody } from "../src/lib/mail.ts";

test("quoted reply history is excluded and never numbered as P1..Pn", () => {
  const body = [
    "初稿收到了，我在周五前改完。",
    "",
    "-----原始邮件-----",
    "发件人: 张三",
    "发送时间: 2026年11月01日 10:00",
    "主题: 组会材料",
    "李老师您好，附件是本周组会材料初稿。",
  ].join("\n");

  const { paragraphs, excluded } = parseMailBody(body);
  assert.deepEqual(
    paragraphs.map((entry) => entry.paragraph.id),
    ["P1"],
  );
  assert.equal(paragraphs[0]!.paragraph.text, "初稿收到了，我在周五前改完。");
  assert.ok(excluded.length >= 1);
  assert.ok(excluded.every((entry) => entry.exclusion === "quote"));
  assert.ok(!paragraphs.some((entry) => entry.paragraph.text.includes("原始邮件")));
});

test("a line starting with > also starts the quoted block", () => {
  const { paragraphs, excluded } = parseMailBody(["好的，我下午处理。", "> 请确认时间", "> 谢谢"].join("\n"));
  assert.equal(paragraphs.length, 1);
  assert.equal(excluded.length, 1);
  assert.equal(excluded[0]!.exclusion, "quote");
});

test("a signature delimiter ends the actionable text", () => {
  const body = ["请在 12 月 10 日前提交分工表。", "", "-- ", "王敏", "课程助教"].join("\n");
  const { paragraphs, excluded } = parseMailBody(body);
  assert.equal(paragraphs.length, 1);
  assert.equal(paragraphs[0]!.paragraph.text, "请在 12 月 10 日前提交分工表。");
  assert.ok(excluded.some((entry) => entry.exclusion === "signature"));
});

test("a Chinese sign-off near the end is treated as the signature", () => {
  const body = ["展示安排下周公布。", "", "祝好", "王敏"].join("\n");
  const { paragraphs, excluded } = parseMailBody(body);
  assert.equal(paragraphs.length, 1);
  assert.ok(excluded.length >= 1);
  assert.ok(excluded.every((entry) => entry.exclusion === "signature"));
});

test("lines inside one block stay together, blank lines split blocks", () => {
  const body = ["第一段第一行", "第一段第二行", "", "第二段"].join("\n");
  const { paragraphs } = parseMailBody(body);
  assert.equal(paragraphs.length, 2);
  assert.equal(paragraphs[0]!.paragraph.text, "第一段第一行\n第一段第二行");
  assert.equal(paragraphs[1]!.paragraph.text, "第二段");
});

test("paragraph ids are sequential over included text only", () => {
  const body = ["A 段内容在这里。", "", "B 段内容在这里。", "", "C 段内容在这里。"].join("\n");
  const { paragraphs } = parseMailBody(body);
  assert.deepEqual(
    paragraphs.map((entry) => entry.paragraph.id),
    ["P1", "P2", "P3"],
  );
});

test("clamping enforces the paragraph limit and renumbers after dropping", () => {
  const body = Array.from({ length: 40 }, (_, index) => `第 ${index + 1} 段：需要确认这件事。`).join("\n\n");
  const { paragraphs } = parseMailBody(body);
  const clamped = clampParagraphs(paragraphs, 30, 12_000);
  assert.equal(clamped.length, 30);
  assert.equal(clamped[0]!.paragraph.id, "P1");
  assert.equal(clamped.at(-1)!.paragraph.id, "P30");
});

test("clamping also stops on the code point budget", () => {
  const body = Array.from({ length: 10 }, () => "一".repeat(100)).join("\n\n");
  const { paragraphs } = parseMailBody(body);
  const clamped = clampParagraphs(paragraphs, 30, 250);
  assert.ok(clamped.length >= 1 && clamped.length <= 2);
  assert.ok(clamped.every((entry) => entry.paragraph.text.length <= 100));
});

test("an empty body yields nothing rather than a phantom paragraph", () => {
  assert.deepEqual(parseMailBody("   \n\n  ").paragraphs, []);
});
