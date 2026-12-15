import { describe, it, expect } from "vitest";
import { advanceRenewal, toMonthly } from "../src/lib/billing";

const d = (iso: string) => new Date(iso);

describe("advanceRenewal", () => {
  it("adds one month", () => {
    expect(advanceRenewal(d("2026-12-15T12:00:00Z"), "MONTHLY").toISOString()).toBe(
      "2027-01-15T12:00:00.000Z",
    );
  });

  it("clamps Jan 31 to Feb 28 in a non-leap year", () => {
    expect(advanceRenewal(d("2025-01-31T12:00:00Z"), "MONTHLY").toISOString()).toBe(
      "2025-02-28T12:00:00.000Z",
    );
  });

  it("clamps Jan 31 to Feb 29 in a leap year", () => {
    expect(advanceRenewal(d("2024-01-31T12:00:00Z"), "MONTHLY").toISOString()).toBe(
      "2024-02-29T12:00:00.000Z",
    );
  });

  it("crosses year boundaries without overflow (Dec 31 -> Jan 31)", () => {
    expect(advanceRenewal(d("2026-12-31T09:30:00Z"), "MONTHLY").toISOString()).toBe(
      "2027-01-31T09:30:00.000Z",
    );
  });

  it("adds three months for quarterly", () => {
    expect(advanceRenewal(d("2026-11-15T12:00:00Z"), "QUARTERLY").toISOString()).toBe(
      "2027-02-15T12:00:00.000Z",
    );
  });

  it("clamps a leap-day anniversary to Feb 28 for yearly", () => {
    expect(advanceRenewal(d("2024-02-29T12:00:00Z"), "YEARLY").toISOString()).toBe(
      "2025-02-28T12:00:00.000Z",
    );
  });

  it("adds six months for semiannual", () => {
    expect(advanceRenewal(d("2026-01-15T00:00:00Z"), "SEMIANNUAL").toISOString()).toBe(
      "2026-07-15T00:00:00.000Z",
    );
  });

  it("adds seven days for weekly", () => {
    expect(advanceRenewal(d("2026-12-14T00:00:00Z"), "WEEKLY").toISOString()).toBe(
      "2026-12-21T00:00:00.000Z",
    );
  });
});

describe("toMonthly", () => {
  it("normalizes yearly to monthly", () => {
    expect(toMonthly(89, "YEARLY")).toBe(7.42);
  });

  it("normalizes quarterly to monthly", () => {
    expect(toMonthly(59.99, "QUARTERLY")).toBe(20);
  });

  it("normalizes weekly to monthly", () => {
    expect(toMonthly(10, "WEEKLY")).toBe(43.33);
  });
});
