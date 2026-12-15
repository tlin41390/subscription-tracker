import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { toMonthly } from "@/lib/billing";
import type { SubscriptionCategory } from "@prisma/client";
import {
  budgetImpact,
  spendByCategory,
} from "@/services/budget-math";
import type { BudgetImpact, BudgetLike, BudgetSubLike } from "@/services/budget-math";
import type { SetBudgetInput, BudgetPreviewInput } from "@/lib/validation/budget";

export interface BudgetStatusDto {
  id: string;
  category: SubscriptionCategory | null;
  monthlyLimit: number;
  monthlySpend: number;
  /** spend as a percentage of the limit (limit 0 → 100 when over) */
  percent: number;
  over: boolean;
}

export async function listBudgets(userId: string): Promise<BudgetStatusDto[]> {
  const budgets = await prisma.budget.findMany({ where: { userId } });
  const subs = await prisma.subscription.findMany({
    where: { userId },
    select: { id: true, category: true, price: true, billingCycle: true, status: true },
  });
  return budgetStatuses(
    budgets,
    subs.map((s) => ({ ...s, price: Number(s.price) })),
  );
}

/** Shared with the dashboard service, which already has the subscriptions. */
export function budgetStatuses(
  budgets: { id: string; category: SubscriptionCategory | null; monthlyLimit: unknown }[],
  subs: BudgetSubLike[],
): BudgetStatusDto[] {
  const { perCategory, overall } = spendByCategory(subs);
  return budgets
    .map((b) => {
      const limit = Number(b.monthlyLimit);
      const spend =
        b.category === null
          ? overall
          : Math.round((perCategory.get(b.category) ?? 0) * 100) / 100;
      const percent = limit > 0 ? Math.round((spend / limit) * 100) : spend > 0 ? 100 : 0;
      return {
        id: b.id,
        category: b.category,
        monthlyLimit: limit,
        monthlySpend: spend,
        percent,
        over: spend > limit,
      };
    })
    .sort((a, b) => {
      if (a.category === null) return -1; // overall first
      if (b.category === null) return 1;
      return a.category.localeCompare(b.category);
    });
}

/** Creates or updates the (userId, category) budget — upsert semantics. */
export async function setBudget(
  userId: string,
  input: SetBudgetInput,
): Promise<{ budget: { id: string; category: SubscriptionCategory | null; monthlyLimit: number }; created: boolean }> {
  const existing = await prisma.budget.findFirst({
    where: { userId, category: input.category },
  });
  const data = { monthlyLimit: input.monthlyLimit };
  const budget = existing
    ? await prisma.budget.update({ where: { id: existing.id }, data })
    : await prisma.budget.create({
        data: { userId, category: input.category, ...data },
      });
  return {
    budget: {
      id: budget.id,
      category: budget.category,
      monthlyLimit: Number(budget.monthlyLimit),
    },
    created: !existing,
  };
}

export async function deleteBudget(userId: string, id: string): Promise<void> {
  const existing = await prisma.budget.findFirst({ where: { id, userId } });
  if (!existing) throw AppError.notFound("Budget");
  await prisma.budget.delete({ where: { id: existing.id } });
}

/**
 * Pre-save check used by the add/edit/renewal flows: returns the budgets
 * the proposed price would push over (empty = everything is fine).
 */
export async function previewBudgetImpact(
  userId: string,
  input: BudgetPreviewInput,
): Promise<BudgetImpact[]> {
  const budgets = await prisma.budget.findMany({ where: { userId } });
  if (budgets.length === 0) return [];

  const subs = await prisma.subscription.findMany({
    where: { userId },
    select: { id: true, category: true, price: true, billingCycle: true, status: true },
  });

  let category = input.category;
  if (input.subscriptionId) {
    const sub = await prisma.subscription.findFirst({
      where: { id: input.subscriptionId, userId },
      select: { category: true },
    });
    if (!sub) throw AppError.notFound("Subscription");
    category ??= sub.category;
  }
  category ??= "OTHER";

  const budgetLikes: BudgetLike[] = budgets.map((b) => ({
    id: b.id,
    category: b.category,
    monthlyLimit: Number(b.monthlyLimit),
  }));

  return budgetImpact({
    budgets: budgetLikes,
    subs: subs.map((s) => ({ ...s, price: Number(s.price) })),
    proposed: { category, monthlyCost: toMonthly(input.price, input.billingCycle) },
    subscriptionId: input.subscriptionId,
  });
}
