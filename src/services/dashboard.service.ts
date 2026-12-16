import "server-only";
import { prisma } from "@/lib/db";
import { toMonthly } from "@/lib/billing";
import type { Subscription } from "@prisma/client";
import type { SubscriptionDto } from "@/services/subscriptions.service";
import { budgetStatuses } from "@/services/budgets.service";
import type { BudgetStatusDto } from "@/services/budgets.service";

export interface DashboardSubscription extends SubscriptionDto {
  unacknowledgedAlerts: number;
}

export interface DashboardAlert {
  id: string;
  subscriptionId: string;
  subscriptionName: string;
  oldPrice: number | null;
  newPrice: number;
  monthlyDelta: number;
  effectiveDate: Date;
}

export interface PendingRenewal {
  subscriptionId: string;
  name: string;
  dueAt: Date;
  currentPrice: number;
  currency: string;
  billingCycle: Subscription["billingCycle"];
}

export interface DashboardData {
  totalMonthly: number;
  activeCount: number;
  subscriptionCount: number;
  unacknowledgedCount: number;
  biggest: { id: string; name: string; monthlyCost: number } | null;
  alerts: DashboardAlert[];
  pendingRenewals: PendingRenewal[];
  subscriptions: DashboardSubscription[];
  spendByMonth: { month: string; total: number }[];
  budgets: BudgetStatusDto[];
}

function toDashboardSubscription(
  sub: Subscription & { _count: { priceChanges: number } },
): DashboardSubscription {
  const price = Number(sub.price);
  return {
    id: sub.id,
    name: sub.name,
    price,
    currency: sub.currency,
    billingCycle: sub.billingCycle,
    category: sub.category,
    status: sub.status,
    monthlyCost: toMonthly(price, sub.billingCycle),
    nextRenewalAt: sub.nextRenewalAt,
    startedAt: sub.startedAt,
    cancelledAt: sub.cancelledAt,
    unacknowledgedAlerts: sub._count.priceChanges,
  };
}

export async function getDashboard(userId: string): Promise<DashboardData> {
  const subs = await prisma.subscription.findMany({
    where: { userId },
    include: {
      _count: { select: { priceChanges: { where: { acknowledgedAt: null } } } },
    },
  });

  const subscriptions = subs
    .map(toDashboardSubscription)
    .sort((a, b) => b.monthlyCost - a.monthlyCost);

  const active = subscriptions.filter((s) => s.status !== "CANCELLED");
  const totalMonthly =
    Math.round(active.reduce((sum, s) => sum + s.monthlyCost, 0) * 100) / 100;
  const biggest = active.length ? active[0] : null;
  const unacknowledgedCount = subscriptions.reduce(
    (sum, s) => sum + s.unacknowledgedAlerts,
    0,
  );

  const recent = await prisma.priceChange.findMany({
    where: { subscription: { userId }, acknowledgedAt: null },
    include: { subscription: { select: { name: true, billingCycle: true } } },
    orderBy: { effectiveDate: "desc" },
    take: 20,
  });

  const alerts: DashboardAlert[] = recent.map((pc) => ({
    id: pc.id,
    subscriptionId: pc.subscriptionId,
    subscriptionName: pc.subscription.name,
    oldPrice: pc.oldPrice === null ? null : Number(pc.oldPrice),
    newPrice: Number(pc.newPrice),
    monthlyDelta:
      Math.round(
        (toMonthly(Number(pc.newPrice), pc.subscription.billingCycle) -
          toMonthly(pc.oldPrice === null ? 0 : Number(pc.oldPrice), pc.subscription.billingCycle)) *
          100,
      ) / 100,
    effectiveDate: pc.effectiveDate,
  }));

  const now = new Date();
  const overdueCandidates = subs.filter(
    (s) => s.status === "ACTIVE" && s.nextRenewalAt < now,
  );
  let pendingRenewals: PendingRenewal[] = [];
  if (overdueCandidates.length > 0) {
    const lastCharges = await prisma.charge.groupBy({
      by: ["subscriptionId"],
      _max: { chargedAt: true },
      // Only PAID charges count as "already confirmed" — the seed (and the
      // upcoming-bill view) creates PENDING charges dated on the renewal.
      where: { subscription: { userId }, status: "PAID" },
    });
    const lastBySub = new Map(
      lastCharges.map((c) => [c.subscriptionId, c._max.chargedAt]),
    );
    pendingRenewals = overdueCandidates
      .filter((s) => {
        const last = lastBySub.get(s.id);
        return !last || last < s.nextRenewalAt;
      })
      .map((s) => ({
        subscriptionId: s.id,
        name: s.name,
        dueAt: s.nextRenewalAt,
        currentPrice: Number(s.price),
        currency: s.currency,
        billingCycle: s.billingCycle,
      }))
      .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  }

  // Actual spend per month over the trailing 12 months (from logged charges).
  const windowStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1),
  );
  const charges = await prisma.charge.findMany({
    where: { subscription: { userId }, chargedAt: { gte: windowStart } },
    select: { amount: true, chargedAt: true },
  });
  const byMonth = new Map<string, number>();
  for (const charge of charges) {
    const key = `${charge.chargedAt.getUTCFullYear()}-${String(
      charge.chargedAt.getUTCMonth() + 1,
    ).padStart(2, "0")}`;
    byMonth.set(key, (byMonth.get(key) ?? 0) + Number(charge.amount));
  }
  const spendByMonth: DashboardData["spendByMonth"] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    spendByMonth.push({
      month: key,
      total: Math.round((byMonth.get(key) ?? 0) * 100) / 100,
    });
  }

  const budgets = await prisma.budget.findMany({ where: { userId } });
  const budgetStatusList = budgetStatuses(
    budgets,
    subs.map((s) => ({
      id: s.id,
      category: s.category,
      price: Number(s.price),
      billingCycle: s.billingCycle,
      status: s.status,
    })),
  );

  return {
    totalMonthly,
    activeCount: active.length,
    subscriptionCount: subscriptions.length,
    unacknowledgedCount,
    biggest: biggest
      ? { id: biggest.id, name: biggest.name, monthlyCost: biggest.monthlyCost }
      : null,
    alerts,
    pendingRenewals,
    subscriptions,
    spendByMonth,
    budgets: budgetStatusList,
  };
}
