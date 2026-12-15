import type { BillingCycle } from "@prisma/client";

const CYCLE_MONTHS: Record<BillingCycle, number> = {
  WEEKLY: 52 / 12,
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMIANNUAL: 6,
  YEARLY: 12,
};

export function toMonthly(price: number, cycle: BillingCycle): number {
  return Math.round((price / CYCLE_MONTHS[cycle]) * 100) / 100;
}
