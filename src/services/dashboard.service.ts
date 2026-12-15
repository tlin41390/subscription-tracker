import "server-only";
import { prisma } from "@/lib/db";
import { toMonthly } from "@/lib/billing";
import type { Subscription } from "@prisma/client";
import type { SubscriptionDto } from "@/services/subscriptions.service";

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

export interface DashboardData {
  totalMonthly: number;
  activeCount: number;
  subscriptionCount: number;
  unacknowledgedCount: number;
  biggest: { id: string; name: string; monthlyCost: number } | null;
  alerts: DashboardAlert[];
  subscriptions: DashboardSubscription[];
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

  return {
    totalMonthly,
    activeCount: active.length,
    subscriptionCount: subscriptions.length,
    unacknowledgedCount,
    biggest: biggest
      ? { id: biggest.id, name: biggest.name, monthlyCost: biggest.monthlyCost }
      : null,
    alerts,
    subscriptions,
  };
}
