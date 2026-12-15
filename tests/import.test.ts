import { describe, it, expect } from "vitest";
import {
  splitCsv,
  parseStatementCsv,
  deduplicateRows,
} from "../src/services/import-csv";
import {
  normalizeMerchant,
  detectRecurring,
} from "../src/services/import-detection";

const daysFrom = (start: string, days: number) =>
  new Date(new Date(start).getTime() + days * 86_400_000);

describe("normalizeMerchant", () => {
  it("strips digits, punctuation and boilerplate tokens", () => {
    expect(normalizeMerchant("NETFLIX.COM 866-579-7172")).toBe("netflix");
    expect(normalizeMerchant("SPOTIFY USA 8004409356")).toBe("spotify");
    expect(normalizeMerchant("AMZN MKTP US*2A3B")).toBe("amzn");
    expect(normalizeMerchant("www.hulu.com/billing")).toBe("hulu");
  });

  it("returns unknown when nothing survives cleaning", () => {
    expect(normalizeMerchant("12345 ???")).toBe("unknown");
  });
});

describe("splitCsv", () => {
  it("handles quoted fields with commas", () => {
    expect(splitCsv('"a, b",c\n"say ""hi""",2')).toEqual([
      ["a, b", "c"],
      ['say "hi"', "2"],
    ]);
  });

  it("recovers an unterminated quote at the line break", () => {
    expect(splitCsv('a,"unterminated\nb,c')).toEqual([
      ["a", "unterminated"],
      ["b", "c"],
    ]);
  });
});

describe("parseStatementCsv", () => {
  const csv = [
    "Date,Description,Amount",
    "2025-01-15,NETFLIX.COM,-12.99",
    '01/20/2025,COFFEE SHOP,"$1,250.00"',
  ].join("\n");

  it("parses ISO + US dates and debits as positive amounts", () => {
    const { rows } = parseStatementCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].date.toISOString().slice(0, 10)).toBe("2025-01-15");
    expect(rows[0].amount).toBe(12.99);
    expect(rows[1].date.toISOString().slice(0, 10)).toBe("2025-01-20");
    expect(rows[1].amount).toBe(1250); // $1,250.00 with comma
  });

  it("collects a bad amount as a fixable issue, keeping the good rows", () => {
    const { rows, issues } = parseStatementCsv(
      "Date,Description,Amount\n2025-01-15,X,abc\n2025-02-15,Y,-5.00",
    );
    expect(rows).toHaveLength(1);
    expect(issues).toHaveLength(1);
    expect(issues[0].rowNumber).toBe(2);
    expect(issues[0].message).toMatch(/Row 2/);
    expect(issues[0].fields.amount).toBe("abc");
    expect(issues[0].fields.description).toBe("X");
  });

  it("collects a bad date and an empty description as issues", () => {
    const { rows, issues } = parseStatementCsv(
      "Date,Description,Amount\nnot-a-date,X,5.00\n2025-01-15,,5.00",
    );
    expect(rows).toHaveLength(0);
    expect(issues.map((i) => i.message)).toEqual([
      expect.stringMatching(/Row 2.*not a valid date/),
      expect.stringMatching(/Row 3.*description is empty/),
    ]);
  });

  it("skips a repeated header row mid-file", () => {
    const { rows, issues } = parseStatementCsv(
      "Date,Description,Amount\n2025-01-15,X,-5.00\nDate,Description,Amount\n2025-02-15,Y,-6.00",
    );
    expect(rows).toHaveLength(2);
    expect(issues).toHaveLength(0);
  });

  it("recovers semicolon-delimited rows automatically", () => {
    const { rows, issues } = parseStatementCsv(
      "Date,Description,Amount\n2025-01-15;PLANET FITNESS;-15.00;100",
    );
    expect(issues).toHaveLength(0);
    expect(rows[0]).toEqual({
      date: new Date("2025-01-15"),
      description: "PLANET FITNESS",
      amount: 15,
    });
  });

  it("flags an unreasonably large amount as a fixable issue", () => {
    const { rows, issues } = parseStatementCsv(
      "Date,Description,Amount\n2025-01-15,X,-999999999.99",
    );
    expect(rows).toHaveLength(0);
    expect(issues[0].message).toMatch(/unreasonably large/);
  });

  it("rejects files without the expected headers", () => {
    expect(() => parseStatementCsv("foo,bar\n1,2")).toThrow(/header/i);
    expect(() => parseStatementCsv("")).toThrow(/empty/i);
  });
});

describe("deduplicateRows", () => {
  it("removes exact duplicates and reports the count", () => {
    const row = { date: daysFrom("2025-01-15", 0), description: "NETFLIX", amount: 12.99 };
    const { unique, duplicatesRemoved } = deduplicateRows([
      row,
      { ...row },
      { ...row, amount: 15.49 },
    ]);
    expect(unique).toHaveLength(2);
    expect(duplicatesRemoved).toBe(1);
  });
});

describe("detectRecurring", () => {
  it("detects a monthly subscription, including a mid-history price step", () => {
    const rows = [
      ...Array.from({ length: 12 }, (_, i) => ({
        date: daysFrom("2024-07-15", i * 30),
        description: "NETFLIX.COM 866-579-7172",
        amount: 12.99,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        date: daysFrom("2024-07-15", (12 + i) * 30),
        description: "NETFLIX.COM 866-579-7172",
        amount: 15.49,
      })),
    ];
    const [suggestion] = detectRecurring(rows);
    expect(suggestion.merchant).toBe("netflix");
    expect(suggestion.billingCycle).toBe("MONTHLY");
    expect(suggestion.charges).toBe(15);
    expect(suggestion.amount).toBe(12.99); // modal (most common) amount
    expect(suggestion.singleCharge).toBe(false);
  });

  it("detects weekly and yearly cadences", () => {
    const weekly = detectRecurring(
      Array.from({ length: 4 }, (_, i) => ({
        date: daysFrom("2025-03-03", i * 7),
        description: "LAUNDRY PLUS",
        amount: 10,
      })),
    );
    expect(weekly[0].billingCycle).toBe("WEEKLY");

    const yearly = detectRecurring([
      { date: daysFrom("2023-01-15", 0), description: "AMAZON PRIME", amount: 89 },
      { date: daysFrom("2023-01-15", 365), description: "AMAZON PRIME", amount: 89 },
      { date: daysFrom("2023-01-15", 730), description: "AMAZON PRIME", amount: 99 },
    ]);
    expect(yearly[0].billingCycle).toBe("YEARLY");
    expect(yearly[0].amount).toBe(89);
  });

  it("omits merchants with irregular cadence", () => {
    const suggestions = detectRecurring([
      { date: daysFrom("2025-01-01", 0), description: "AMZN MKTP US*2A3B", amount: 23.45 },
      { date: daysFrom("2025-01-19", 0), description: "AMZN MKTP US*3B7C", amount: 61.2 },
      { date: daysFrom("2025-02-30".replace("02", "03"), 0), description: "AMZN MKTP US*9Q1Z", amount: 12.11 },
      { date: daysFrom("2025-03-20", 0), description: "AMZN MKTP US*9Q1Z", amount: 8.99 },
    ]);
    expect(suggestions.find((s) => s.merchant === "amzn")).toBeUndefined();
  });

  it("flags single-charge merchants instead of omitting them", () => {
    const suggestions = detectRecurring([
      { date: daysFrom("2025-01-01", 0), description: "WEIRD WIDGETS", amount: 49.99 },
      { date: daysFrom("2025-01-01", 5), description: "NETFLIX.COM", amount: 12.99 },
      { date: daysFrom("2025-02-01", 0), description: "NETFLIX.COM", amount: 12.99 },
    ]);
    const weird = suggestions.find((s) => s.merchant === "weird");
    expect(weird?.singleCharge).toBe(true);
    expect(weird?.billingCycle).toBeNull();
    const netflix = suggestions.find((s) => s.merchant === "netflix");
    expect(netflix?.singleCharge).toBe(false);
  });

  it("rejects a merchant whose amounts swing too wildly", () => {
    const suggestions = detectRecurring([
      { date: daysFrom("2025-01-01", 0), description: "GENERAL STORE", amount: 5 },
      { date: daysFrom("2025-01-31", 0), description: "GENERAL STORE", amount: 40 },
      { date: daysFrom("2025-03-02", 0), description: "GENERAL STORE", amount: 6 },
    ]);
    expect(suggestions.find((s) => s.merchant === "general")).toBeUndefined();
  });
});
