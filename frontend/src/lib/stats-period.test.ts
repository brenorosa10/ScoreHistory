import { describe, expect, it } from "vitest";
import { civilDateInZone, statsPeriodQuery } from "@/lib/stats-period";

describe("stats period ranges in America/Sao_Paulo", () => {
  it("uses the Sao Paulo calendar day when UTC is already the next date", () => {
    const lateEvening = new Date("2026-12-31T02:30:00.000Z");
    expect(civilDateInZone(lateEvening, "America/Sao_Paulo")).toEqual({ year: 2026, month: 12, day: 30 });
  });

  it("starts the current week on Monday and ends today", () => {
    const wednesday = new Date("2026-12-30T15:00:00.000Z");
    expect(statsPeriodQuery("week", wednesday)).toEqual({
      period: "range",
      from: "2026-12-28",
      to: "2026-12-30",
    });
  });

  it("keeps Monday as the start when today is Monday", () => {
    const monday = new Date("2026-12-28T12:00:00.000Z");
    expect(statsPeriodQuery("week", monday)).toEqual({
      period: "range",
      from: "2026-12-28",
      to: "2026-12-28",
    });
  });

  it("starts Sunday's week on the previous Monday", () => {
    const sunday = new Date("2027-01-03T15:00:00.000Z");
    expect(statsPeriodQuery("week", sunday)).toEqual({
      period: "range",
      from: "2026-12-28",
      to: "2027-01-03",
    });
  });

  it("goes back three calendar months and clamps the day", () => {
    const endOfMay = new Date("2026-05-31T15:00:00.000Z");
    expect(statsPeriodQuery("quarter", endOfMay)).toEqual({
      period: "range",
      from: "2026-02-28",
      to: "2026-05-31",
    });
  });

  it("crosses the year when subtracting three months", () => {
    const january = new Date("2026-01-15T15:00:00.000Z");
    expect(statsPeriodQuery("quarter", january)).toEqual({
      period: "range",
      from: "2025-10-15",
      to: "2026-01-15",
    });
  });

  it("keeps month, year and custom interval on the existing query shape", () => {
    const now = new Date("2026-12-30T15:00:00.000Z");
    expect(statsPeriodQuery("month", now)).toEqual({ period: "month" });
    expect(statsPeriodQuery("year", now)).toEqual({ period: "year" });
    expect(statsPeriodQuery("range", now, { from: "2026-12-01", to: "2026-12-10" })).toEqual({
      period: "range",
      from: "2026-12-01",
      to: "2026-12-10",
    });
  });
});
