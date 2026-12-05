/**
 * Calendar dates of the club are plain `YYYY-MM-DD` strings.
 * "Today" always depends on the club time zone (Asia/Bishkek by default),
 * never on the time zone of the server or the device.
 */
export type IsoDate = string;

export const DEFAULT_TIME_ZONE = 'Asia/Bishkek';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isIsoDate(value: string): boolean {
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function partsInTimeZone(timeZone: string, instant: Date): Record<string, string> {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(instant)) out[p.type] = p.value;
  return out;
}

/** The calendar date of `instant` in the given time zone. */
export function todayInTimeZone(timeZone: string, instant: Date = new Date()): IsoDate {
  const p = partsInTimeZone(timeZone, instant);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Wall-clock time `HH:mm` of `instant` in the given time zone. */
export function timeInTimeZone(timeZone: string, instant: Date = new Date()): string {
  const p = partsInTimeZone(timeZone, instant);
  return `${p.hour}:${p.minute}`;
}

/** Offset of the time zone from UTC at `instant`, in minutes (Asia/Bishkek → 360). */
export function timeZoneOffsetMinutes(timeZone: string, instant: Date): number {
  const p = partsInTimeZone(timeZone, instant);
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  const truncated = Math.floor(instant.getTime() / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60000);
}

/** The instant when `date` begins (00:00) in the given time zone. */
export function startOfDayInstant(date: IsoDate, timeZone: string): Date {
  const utcMidnight = isoDateToUtcDate(date).getTime();
  const guess = new Date(
    utcMidnight - timeZoneOffsetMinutes(timeZone, new Date(utcMidnight)) * 60000,
  );
  // Re-check with the offset at the guessed instant (handles DST shifts).
  const offset = timeZoneOffsetMinutes(timeZone, guess);
  return new Date(utcMidnight - offset * 60000);
}

export function isoDateToUtcDate(date: IsoDate): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function utcDateToIsoDate(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return utcDateToIsoDate(new Date(isoDateToUtcDate(date).getTime() + days * DAY_MS));
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((isoDateToUtcDate(to).getTime() - isoDateToUtcDate(from).getTime()) / DAY_MS);
}

/** Day of week, Monday = 0 … Sunday = 6. */
export function weekdayIndex(date: IsoDate): number {
  return (isoDateToUtcDate(date).getUTCDay() + 6) % 7;
}

/** The week starts on Wednesday (Monday = 0 … Wednesday = 2). */
export const WEEK_START_WEEKDAY = 2;

/** Position of the date inside its week: Wednesday = 0 … Tuesday = 6. */
export function dayOfWeekIndex(date: IsoDate): number {
  return (weekdayIndex(date) - WEEK_START_WEEKDAY + 7) % 7;
}

/** First day (Wednesday) of the week that contains `date`. */
export function weekStartOf(date: IsoDate): IsoDate {
  return addDays(date, -dayOfWeekIndex(date));
}

/** The seven dates Wednesday…Tuesday of the week starting at `weekStart`. */
export function weekDates(weekStart: IsoDate): IsoDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/** All dates from `from` to `to` inclusive. */
export function dateRange(from: IsoDate, to: IsoDate): IsoDate[] {
  const n = daysBetween(from, to);
  if (n < 0) return [];
  return Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

/** First and last date of the month that contains `date`. */
export function monthBounds(date: IsoDate): { from: IsoDate; to: IsoDate } {
  const d = isoDateToUtcDate(date);
  const from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const to = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  return { from: utcDateToIsoDate(from), to: utcDateToIsoDate(to) };
}
