import { describe, expect, it } from "vitest";
import { countOf, dayKey, dayLabel, formatDate, formatTime, formatWhen, numberWord, pagesFound } from "./format";

const now = new Date("2026-12-09T12:00:00Z");

describe("format", () => {
  it("prints a publish date in UTC", () => {
    expect(formatDate("2026-11-02T23:30:00Z")).toBe("2 November 2026");
  });

  it("counts with the right noun", () => {
    expect(countOf(1, "page")).toBe("1 page");
    expect(countOf(0, "visit")).toBe("0 visits");
    expect(numberWord(10)).toBe("Ten");
    expect(numberWord(40)).toBe("40");
  });

  it("says how many pages a search found", () => {
    expect(pagesFound(5)).toBe("5 pages found");
    expect(pagesFound(1)).toBe("1 page found");
    expect(pagesFound(0)).toBe("no pages found");
  });

  it("gives the calendar day in the zone asked for", () => {
    expect(dayKey("2026-12-09T23:30:00Z", "UTC")).toBe("2026-12-09");
    expect(dayKey("2026-12-09T23:30:00Z", "Asia/Karachi")).toBe("2026-12-10");
  });

  it("prints 24 hour time", () => {
    expect(formatTime("2026-12-09T00:05:00Z", "UTC")).toBe("00:05");
    expect(formatTime("2026-12-09T21:47:00Z", "UTC")).toBe("21:47");
  });

  it("names days relative to now", () => {
    expect(dayLabel("2026-12-09T01:00:00Z", now, "UTC")).toEqual({ title: "Today", detail: "Wednesday 9 December" });
    expect(dayLabel("2026-12-08T23:00:00Z", now, "UTC")).toEqual({ title: "Yesterday", detail: "Tuesday 8 December" });
    expect(dayLabel("2026-12-07T10:00:00Z", now, "UTC")).toEqual({ title: "Monday", detail: "7 December" });
    expect(dayLabel("2026-03-14T10:00:00Z", now, "UTC")).toEqual({ title: "14 March 2026", detail: "Saturday" });
  });

  it("says when in a few characters", () => {
    expect(formatWhen("2026-12-09T10:42:00Z", now, "UTC")).toBe("Today 10:42");
    expect(formatWhen("2026-12-08T21:47:00Z", now, "UTC")).toBe("Yesterday 21:47");
    expect(formatWhen("2026-12-07T18:22:00Z", now, "UTC")).toBe("Monday 18:22");
    expect(formatWhen("2026-03-14T09:58:00Z", now, "UTC")).toBe("14 Mar 09:58");
    expect(formatWhen("2025-03-14T09:58:00Z", now, "UTC")).toBe("14 Mar 2025 09:58");
  });
});
