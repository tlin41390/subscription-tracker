import { describe, it, expect } from "vitest";
import { spendByCategory, budgetImpact } from "../src/services/budget-math";
import type { BudgetSubLike, BudgetLike } from "../src/services/budget-math";
import type { SubscriptionCategory } from "@prisma/client";

const cat = (c: string) => c as SubscriptionCategory;

const sub = (overrides: Partial<BudgetSubLike> = {}): BudgetSubLike => ({
  id: "sub-1",
  category: cat("STREAMING"),
  price: 10,
  billingCycle: "MONTHLY",
  status: "ACTIVE",
  ...overrides,
});

const budget = (overrides: Partial<BudgetLike> = {}): BudgetLike => ({
  id: "b1",
  category: null,
  monthlyLimit: 50,
  ...overrides,
});

describe("spendByCategory", () => {
  it("normalizes weekly and yearly prices to monthly", () => {
    const { perCategory, overall } = spendByCategory([
      sub({ id: "1", category: cat("MUSIC"), price: 10, billingCycle: "WEEKLY" }), // 43.33
      sub({ id: "2", category: cat("MUSIC"), price: 24, billingCycle: "MONTHLY" }),
      sub({ id: "3", category: cat("OTHER"), price: 120, billingCycle: "YEARLY" }), // 10
    ]);
    expect(Math.round(perCategory.get(cat("MUSIC"))! * 100) / 100).toBeCloseTo(67.33, 2);
    expect(perCategory.get(cat("OTHER"))).toBe(10);
    expect(overall).toBeCloseTo(77.33, 2);
  });

  it("ignores cancelled subscriptions", () => {
    const { overall } = spendByCategory([
      sub({ id: "1", status: "CANCELLED", price: 100 }),
      sub({ id: "2", price: 10 }),
    ]);
    expect(overall).toBe(10);
  });
});

describe("budgetImpact", () => {
  it("returns nothing when the proposal fits", () => {
    const impacts = budgetImpact({
      budgets: [budget()],
      subs: [sub({ price: 10 })],
      proposed: { category: cat("STREAMING"), monthlyCost: 20 },
    });
    expect(impacts).toEqual([]);
  });

  it("flags both the overall and category budgets for a new subscription", () => {
    const impacts = budgetImpact({
      budgets: [
        budget({ id: "overall", category: null, monthlyLimit: 25 }),
        budget({ id: "streaming", category: cat("STREAMING"), monthlyLimit: 8 }),
      ],
      subs: [sub({ price: 20 })],
      proposed: { category: cat("STREAMING"), monthlyCost: 10 },
    });
    expect(impacts).toHaveLength(2);
    const overall = impacts.find((i) => i.budgetId === "overall")!;
    const streaming = impacts.find((i) => i.budgetId === "streaming")!;
    expect(overall).toMatchObject({ currentMonthly: 20, projectedMonthly: 30, overBy: 5 });
    expect(streaming).toMatchObject({ currentMonthly: 20, projectedMonthly: 30, overBy: 22 });
  });

  it("excludes the edited subscription's old contribution when repricing", () => {
    const impacts = budgetImpact({
      budgets: [budget({ monthlyLimit: 25 })],
      subs: [sub({ id: "edit-me", price: 20 }), sub({ id: "other", price: 5 })],
      proposed: { category: cat("STREAMING"), monthlyCost: 10 },
      subscriptionId: "edit-me",
    });
    // other sub stays at 5; 5 + 10 = 15 → under the 25 limit
    expect(impacts).toEqual([]);
  });

  it("skips budgets for categories the proposal does not touch", () => {
    const impacts = budgetImpact({
      budgets: [
        budget({ id: "gaming", category: cat("GAMING"), monthlyLimit: 5 }),
        budget({ id: "overall", category: null, monthlyLimit: 8 }),
      ],
      subs: [],
      proposed: { category: cat("STREAMING"), monthlyCost: 10 },
    });
    // GAMING bucket stays at 0 → fine; only overall trips (10 > 8)
    expect(impacts).toHaveLength(1);
    expect(impacts[0].budgetId).toBe("overall");
  });

  it("treats a moved-to category correctly when editing", () => {
    const impacts = budgetImpact({
      budgets: [
        budget({ id: "music", category: cat("MUSIC"), monthlyLimit: 12 }),
        budget({ id: "streaming", category: cat("STREAMING"), monthlyLimit: 50 }),
      ],
      subs: [sub({ id: "s", category: cat("STREAMING"), price: 20 })],
      proposed: { category: cat("MUSIC"), monthlyCost: 10 },
      subscriptionId: "s",
    });
    // sub leaves STREAMING (20 → 0) and enters MUSIC (0 → 10) → under both
    expect(impacts).toEqual([]);
  });
});
