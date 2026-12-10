/**
 * Turning "本周五 17:00" into a real moment, without pretending to be sure.
 *
 * The model is told to copy the due text verbatim, so the parsing happens here,
 * in the open, and the result carries its own precision: a date-only due time
 * stays date-only (23:59 local) and the UI says so instead of inventing 17:00.
 */
export type DuePrecision = "none" | "date" | "time";

export interface ParsedDue {
  at: Date | null;
  precision: DuePrecision;
  /** The matched fragment, for showing "识别自：本周五". */
  matched: string | null;
}

const EMPTY: ParsedDue = { at: null, precision: "none", matched: null };

interface TimePart {
  hours: number;
  minutes: number;
}

function buildTime(hoursRaw: string | undefined, minutesRaw: string | undefined, meridiemRaw: string | undefined): TimePart | null {
  let hours = Number(hoursRaw ?? NaN);
  const minutes = Number(minutesRaw ?? 0);
  const meridiem = (meridiemRaw ?? "").toLowerCase();
  if (meridiem === "pm" && hours < 12) hours += 12;
  if (meridiem === "am" && hours === 12) hours = 0;
  if (!Number.isFinite(hours) || hours > 23 || minutes > 59) return null;
  return { hours, minutes };
}

function findTime(text: string): TimePart | null {
  // 17:00 / 5:30pm
  const clock = text.match(/(\d{1,2})\s*[:：]\s*(\d{2})\s*(am|pm)?/i);
  if (clock) return buildTime(clock[1], clock[2], clock[3]);

  // 5 pm / 5pm
  const meridiem = text.match(/(\d{1,2})\s*(am|pm)\b/i);
  if (meridiem) return buildTime(meridiem[1], "0", meridiem[2]);

  // 五点 / 5 点 / 17 时
  const chinese = text.match(/(\d{1,2})\s*[点時时]\s*(?:(\d{1,2})\s*分?)?/);
  if (chinese) return buildTime(chinese[1], chinese[2], undefined);

  return null;
}

function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function withTime(day: Date, time: TimePart | null, precision: DuePrecision): ParsedDue {
  const at = new Date(day);
  if (time) at.setHours(time.hours, time.minutes, 0, 0);
  else at.setHours(23, 59, 0, 0);
  return { at, precision, matched: null };
}

function nextWeekday(from: Date, weekday: number, forceNextWeek: boolean): Date {
  const day = startOfDay(from);
  const delta = (weekday - day.getDay() + 7) % 7;
  const add = delta === 0 && !forceNextWeek ? 0 : delta === 0 ? 7 : delta;
  day.setDate(day.getDate() + add);
  return day;
}

const CN_WEEKDAYS: Record<string, number> = {
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
};

/**
 * @param raw   the verbatim due text from the mail
 * @param sentAt when the mail was sent (relative dates are interpreted from here)
 * @param now   "today" for the user, defaults to sentAt
 */
export function parseDue(raw: string | null | undefined, sentAt: string | null, now?: Date): ParsedDue {
  if (!raw || !raw.trim()) return EMPTY;
  const text = raw.trim();
  const base = now ?? (sentAt ? new Date(sentAt) : new Date());
  if (Number.isNaN(base.getTime())) return EMPTY;

  const time = findTime(text);

  // 2026年11月15日 / 2026-11-15
  const fullDate = text.match(/(\d{4})\s*[年\-/.]\s*(\d{1,2})\s*[月\-/.]\s*(\d{1,2})\s*[日号]?/);
  if (fullDate) {
    const at = new Date(Number(fullDate[1]), Number(fullDate[2]) - 1, Number(fullDate[3]), 23, 59, 0, 0);
    if (time) at.setHours(time.hours, time.minutes, 0, 0);
    return { at, precision: time ? "time" : "date", matched: fullDate[0] };
  }

  // 11月15日
  const monthDay = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (monthDay) {
    const month = Number(monthDay[1]) - 1;
    const day = Number(monthDay[2]);
    let year = base.getFullYear();
    const candidate = new Date(year, month, day, 23, 59, 0, 0);
    if (candidate.getTime() < startOfDay(base).getTime() - 180 * 86_400_000) year += 1;
    const at = new Date(year, month, day, 23, 59, 0, 0);
    if (time) at.setHours(time.hours, time.minutes, 0, 0);
    return { at, precision: time ? "time" : "date", matched: monthDay[0] };
  }

  // 11/15 or 11-15
  const slash = text.match(/(?:^|\D)(\d{1,2})\s*[/\-]\s*(\d{1,2})(?:\D|$)/);
  if (slash) {
    const month = Number(slash[1]) - 1;
    const day = Number(slash[2]);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      const at = new Date(base.getFullYear(), month, day, 23, 59, 0, 0);
      if (time) at.setHours(time.hours, time.minutes, 0, 0);
      return { at, precision: time ? "time" : "date", matched: slash[0].trim() };
    }
  }

  // 今天 / 明天 / 后天 / 今晚 / 明早
  const relative: Array<[RegExp, number]> = [
    [/(今天|今日|今晚|today)/i, 0],
    [/(明天|明日|明早|tomorrow)/i, 1],
    [/(后天)/, 2],
  ];
  for (const [re, offset] of relative) {
    if (re.test(text)) {
      const day = startOfDay(base);
      day.setDate(day.getDate() + offset);
      const evening = /今晚|明早|night/i.test(text);
      const parsed = withTime(day, time ?? (evening ? { hours: 20, minutes: 0 } : null), time ? "time" : "date");
      return { ...parsed, matched: text.match(re)?.[0] ?? null };
    }
  }

  // 本周五 / 这周三 / 下周一 / 星期五
  const weekday = text.match(/(本周|这周|下周|周|星期)\s*([一二三四五六日天])/);
  if (weekday) {
    const forcedNext = weekday[1] === "下周";
    const day = nextWeekday(base, CN_WEEKDAYS[weekday[2]!]!, forcedNext);
    const parsed = withTime(day, time, time ? "time" : "date");
    return { ...parsed, matched: weekday[0] };
  }

  // 月底
  if (/(月底|月末)/.test(text)) {
    const at = new Date(base.getFullYear(), base.getMonth() + 1, 0, 23, 59, 0, 0);
    return { at, precision: time ? "time" : "date", matched: "月底" };
  }

  // english weekday: Friday, next Monday
  const enWeekday = text.match(/\b(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);
  if (enWeekday) {
    const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const index = names.indexOf(enWeekday[2]!.toLowerCase());
    const day = nextWeekday(base, index, Boolean(enWeekday[1]));
    const parsed = withTime(day, time, time ? "time" : "date");
    return { ...parsed, matched: enWeekday[0] };
  }

  // only a clock time: today at that time, or tomorrow if it already passed
  if (time) {
    const at = new Date(base);
    at.setHours(time.hours, time.minutes, 0, 0);
    if (at.getTime() < Date.now() && startOfDay(at).getTime() === startOfDay(new Date()).getTime()) {
      at.setDate(at.getDate() + 1);
    }
    return { at, precision: "time", matched: text };
  }

  return EMPTY;
}
