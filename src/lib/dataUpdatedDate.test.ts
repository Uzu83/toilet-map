import { describe, expect, it } from "vitest";
import { formatDataUpdatedDate, normalizeYmd } from "@/lib/dataUpdatedDate";

describe("normalizeYmd (#74)", () => {
  it("accepts YYYY-MM-DD and rejects anything else", () => {
    expect(normalizeYmd("2026-12-01")).toBe("2026-12-01");
    expect(normalizeYmd(null)).toBeNull();
    expect(normalizeYmd(undefined)).toBeNull();
    expect(normalizeYmd("2026-12-01T06:19:00+09:00")).toBeNull();
    expect(normalizeYmd("2026-02-30")).toBeNull();
    expect(normalizeYmd(20261201)).toBeNull();
  });
});

describe("formatDataUpdatedDate (#74)", () => {
  it("formats the JST calendar date in 4 locales without shifting the day", () => {
    expect(formatDataUpdatedDate("2026-12-01", "ja")).toBe("2026年12月1日");
    expect(formatDataUpdatedDate("2026-12-01", "en")).toBe("December 1, 2026");
    expect(formatDataUpdatedDate("2026-12-01", "ko")).toBe("2026년 12월 1일");
    expect(formatDataUpdatedDate("2026-12-01", "zh")).toBe("2026年12月1日");
  });

  it("returns null for invalid input", () => {
    expect(formatDataUpdatedDate("", "ja")).toBeNull();
  });
});
