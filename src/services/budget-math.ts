import { toMonthly } from "../lib/billing";
import type { BillingCycle, SubscriptionCategory } from "@prisma/client";

// Pure budget arithmetic — no database, no server-only imports, so the
// service layer and the unit tests can share exactly the same rules.

export interface BudgetSubLike {
  id: string;
  category: SubscriptionCategory;
  price: number;
  billingCycle: BillingCycle;
  status: string;
}

export interface BudgetLike {
  id: string;
  category: SubscriptionCategory | null;
  monthlyLimit: number;
}

export interface BudgetImpact {
  budgetId: string;
  category: SubscriptionCategory | null;
  monthlyLimit: number;
  /** Active spend in the bucket as it stands today. */
  currentMonthly: number;
  /** currentMonthly with the proposal applied. */
  projectedMonthly: number;
  overBy: number;
}

export interface CategorySpend {
  perCategory: Map<SubscriptionCategory, number>;
  overall: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Normalized monthly spend for active (non-cancelled) subscriptions. */
export function spendByCategory(subs: BudgetSubLike[]): CategorySpend {
  const perCategory = new Map<SubscriptionCategory, number>();
  let overall = 0;
  for (const sub of subs) {
    if (sub.status === "CANCELLED") continue;
    const monthly = toMonthly(sub.price, sub.billingCycle);
    perCategory.set(sub.category, (perCategory.get(sub.category) ?? 0) + monthly);
    overall += monthly;
  }
  return { perCategory, overall: round(overall) };
}

/**
 * Which budgets would the proposed price change exceed? The proposal adds
 * its monthly cost to both the overall bucket and its own category bucket;
 * when subscriptionId is given, that subscription's current contribution
 * (old price) is removed first, since it is being replaced. Returns only
 * the budgets that would tip over (empty array = all good).
 */
export function budgetImpact(params: {
  budgets: BudgetLike[];
  subs: BudgetSubLike[];
  proposed: { category: SubscriptionCategory; monthlyCost: number };
  subscriptionId?: string;
}): BudgetImpact[] {
  const { perCategory, overall } = spendByCategory(params.subs);

  const projectedCategory = new Map(perCategory);
  let projectedOverall = overall;
  if (params.subscriptionId) {
    const existing = params.subs.find(
      (s) => s.id === params.subscriptionId && s.status !== "CANCELLED",
    );
    if (existing) {
      const old = toMonthly(existing.price, existing.billingCycle);
      projectedCategory.set(
        existing.category,
        (projectedCategory.get(existing.category) ?? 0) - old,
      );
      projectedOverall -= old;
    }
  }
  projectedOverall = round(projectedOverall + params.proposed.monthlyCost);
  projectedCategory.set(
    params.proposed.category,
    round((projectedCategory.get(params.proposed.category) ?? 0) + params.proposed.monthlyCost),
  );

  const impacts: BudgetImpact[] = [];
  for (const budget of params.budgets) {
    const isOverall = budget.category === null;
    const current = isOverall
      ? round(overall)
      : round(perCategory.get(budget.category as SubscriptionCategory) ?? 0);
    const projected = isOverall
      ? projectedOverall
      : round(projectedCategory.get(budget.category as SubscriptionCategory) ?? 0);
    if (projected > budget.monthlyLimit + 0.005) {
      impacts.push({
        budgetId: budget.id,
        category: budget.category,
        monthlyLimit: round(budget.monthlyLimit),
        currentMonthly: current,
        projectedMonthly: projected,
        overBy: round(projected - budget.monthlyLimit),
      });
    }
  }
  return impacts;
}
