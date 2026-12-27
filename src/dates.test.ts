import { describe, expect, it } from "vitest";
import {
  formatDateOnly,
  formatTimestampInJohannesburg,
  getDueBucket,
  getJohannesburgDate,
} from "./dates";

describe("date-only handling", () => {
  it("uses the Johannesburg calendar date for workspace grouping", () => {
    expect(getJohannesburgDate(new Date("2026-03-16T22:30:00.000Z"))).toBe("2026-03-17");
  });

  it("formats a stored date-only value without shifting its calendar day", () => {
    expect(formatDateOnly("2026-03-16")).toContain("16");
    expect(formatDateOnly("2026-03-16")).not.toContain("17");
  });

  it("displays timestamps in Johannesburg local time", () => {
    expect(formatTimestampInJohannesburg("2026-03-16T22:30:00.000Z")).toContain("17 Mar 2026");
    expect(formatTimestampInJohannesburg("2026-03-16T22:30:00.000Z")).toContain("00:30");
  });

  it("classifies date-only values against the Johannesburg reference day", () => {
    expect(getDueBucket("2026-03-15", "2026-03-16")).toBe("overdue");
    expect(getDueBucket("2026-03-16", "2026-03-16")).toBe("today");
    expect(getDueBucket("2026-03-17", "2026-03-16")).toBe("upcoming");
    expect(getDueBucket(null, "2026-03-16")).toBe("no-date");
  });
});
