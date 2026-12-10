import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDue } from "../src/lib/due.ts";

const SENT_AT = "2026-12-02T09:15:00+08:00"; // a Wednesday

function parts(date: Date | null) {
  assert.ok(date, "expected a parsed date");
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hours: date.getHours(),
    minutes: date.getMinutes(),
  };
}

test("an absolute date with a clock time keeps both", () => {
  const due = parseDue("12 月 18 日 17:00", SENT_AT);
  assert.equal(due.precision, "time");
  assert.deepEqual(parts(due.at), { year: 2026, month: 12, day: 18, hours: 17, minutes: 0 });
});

test("a date without a time stays date-only and lands at end of day", () => {
  const due = parseDue("2026 年 12 月 18 日", SENT_AT);
  assert.equal(due.precision, "date");
  assert.deepEqual(parts(due.at), { year: 2026, month: 12, day: 18, hours: 23, minutes: 59 });
});

test("this week's Friday is resolved against the mail's sent date", () => {
  const due = parseDue("本周五前发回", SENT_AT);
  assert.equal(due.precision, "date");
  assert.deepEqual(parts(due.at), { year: 2026, month: 12, day: 4, hours: 23, minutes: 59 });
});

test("next week's Monday is the Monday of the following week", () => {
  const due = parseDue("下周一公布", SENT_AT);
  assert.deepEqual(parts(due.at), { year: 2026, month: 12, day: 7, hours: 23, minutes: 59 });
});

test("relative day words shift from the sent date", () => {
  assert.deepEqual(parts(parseDue("明天中午前", SENT_AT).at), { year: 2026, month: 12, day: 3, hours: 23, minutes: 59 });
  assert.deepEqual(parts(parseDue("后天", SENT_AT).at), { year: 2026, month: 12, day: 4, hours: 23, minutes: 59 });
});

test("a time attached to a weekday is recognised", () => {
  const due = parseDue("本周五 17:00 之前", SENT_AT);
  assert.equal(due.precision, "time");
  assert.deepEqual(parts(due.at), { year: 2026, month: 12, day: 4, hours: 17, minutes: 0 });
});

test("english weekdays work too", () => {
  const due = parseDue("by Friday 5 pm", SENT_AT);
  assert.equal(due.precision, "time");
  assert.deepEqual(parts(due.at), { year: 2026, month: 12, day: 4, hours: 17, minutes: 0 });
});

test("unparseable text stays unparsed instead of inventing a deadline", () => {
  const due = parseDue("尽快", SENT_AT);
  assert.equal(due.precision, "none");
  assert.equal(due.at, null);
});

test("missing or empty due text is none", () => {
  assert.equal(parseDue(null, SENT_AT).precision, "none");
  assert.equal(parseDue("   ", SENT_AT).precision, "none");
});

test("a past month/day rolls into next year rather than silently going back", () => {
  // sent in December, mail says "1 月 5 日" -> next year's January
  const due = parseDue("1 月 5 日", SENT_AT);
  assert.equal(due.at?.getFullYear(), 2027);
  assert.equal(due.at?.getMonth(), 0);
  assert.equal(due.at?.getDate(), 5);
});
