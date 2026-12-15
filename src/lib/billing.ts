import type { BillingCycle } from "@prisma/client";

const CYCLE_MONTHS: Record<BillingCycle, number> = {
  WEEKLY: 12 / 52, // months per weekly cycle
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMIANNUAL: 6,
  YEARLY: 12,
};

export function toMonthly(price: number, cycle: BillingCycle): number {
  return Math.round((price / CYCLE_MONTHS[cycle]) * 100) / 100;
}

export function advanceRenewal(from: Date, cycle: BillingCycle): Date {
  const next = new Date(from);
  if (cycle === "WEEKLY") {
    next.setUTCDate(next.getUTCDate() + 7);
    return next;
  }
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + CYCLE_MONTHS[cycle]);
  const daysInTargetMonth = new Date(
    Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
  ).getUTCDate();
  next.setUTCDate(Math.min(day, daysInTargetMonth));
  return next;
}
