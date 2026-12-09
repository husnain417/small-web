const longDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "2 November 2026". In UTC, so the server and every browser print the same day. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : longDate.format(date);
}

/** "1 page", "3 pages". */
export function countOf(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "5 pages found", "1 page found", "no pages found": what a search came back with. */
export function pagesFound(count: number): string {
  return count === 0 ? "no pages found" : `${countOf(count, "page")} found`;
}

const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

/** "Ten", "Five", then digits from 13 up. For the sentence under the wordmark. */
export function numberWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}

/*
 * Times a person did something (history) are shown in their own time zone,
 * unlike publish dates. They are only ever rendered in the browser. Every
 * function takes the zone so tests can fix it.
 */

function parts(date: Date, timeZone: string | undefined, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone }).format(date);
}

/** "2026-12-09": the calendar day of an instant in a zone. Sorts and compares as text. */
export function dayKey(iso: string | Date, timeZone?: string): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(date);
}

/** Whole calendar days from `key` to `todayKey`. Both are `dayKey` values. */
function daysBetween(key: string, todayKey: string): number {
  return Math.round((Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${key}T00:00:00Z`)) / 86_400_000);
}

/** "10:42", 24 hour. */
export function formatTime(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return parts(date, timeZone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

export interface DayLabel {
  /** "Today", "Yesterday", "Monday" (within the last week) or "14 March 2026". */
  title: string;
  /** The rest of the date: "Wednesday 9 December", "7 December" or "Saturday". */
  detail: string;
}

/** How a day is named in History, relative to now. */
export function dayLabel(iso: string, now: Date, timeZone?: string): DayLabel {
  const date = new Date(iso);
  const ago = daysBetween(dayKey(date, timeZone), dayKey(now, timeZone));
  const weekday = parts(date, timeZone, { weekday: "long" });
  const dayMonth = parts(date, timeZone, { day: "numeric", month: "long" });
  if (ago === 0) return { title: "Today", detail: `${weekday} ${dayMonth}` };
  if (ago === 1) return { title: "Yesterday", detail: `${weekday} ${dayMonth}` };
  if (ago > 1 && ago < 7) return { title: weekday, detail: dayMonth };
  return { title: parts(date, timeZone, { day: "numeric", month: "long", year: "numeric" }), detail: weekday };
}

/** "Yesterday 21:47", "Monday 18:22", "14 Mar 09:58": when a visit happened, in a few characters. */
export function formatWhen(iso: string, now: Date, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const ago = daysBetween(dayKey(date, timeZone), dayKey(now, timeZone));
  const time = formatTime(iso, timeZone);
  if (ago === 0) return `Today ${time}`;
  if (ago === 1) return `Yesterday ${time}`;
  if (ago > 1 && ago < 7) return `${parts(date, timeZone, { weekday: "long" })} ${time}`;
  const sameYear = dayKey(date, timeZone).slice(0, 4) === dayKey(now, timeZone).slice(0, 4);
  return `${parts(date, timeZone, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })} ${time}`;
}
