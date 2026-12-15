import "server-only";
import type { Subscription } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { toMonthly } from "@/lib/billing";
import type {
  CreateSubscriptionInput,
  ListQuery,
  UpdateSubscriptionInput,
} from "@/lib/validation/subscription";

export interface SubscriptionDto {
  id: string;
  name: string;
  price: number;
  currency: string;
  billingCycle: Subscription["billingCycle"];
  category: Subscription["category"];
  status: Subscription["status"];
  monthlyCost: number;
  nextRenewalAt: Date;
  startedAt: Date | null;
  cancelledAt: Date | null;
}

export interface SubscriptionDetailDto extends SubscriptionDto {
  priceChanges: {
    id: string;
    oldPrice: number | null;
    newPrice: number;
    effectiveDate: Date;
    source: string;
    acknowledgedAt: Date | null;
  }[];
}

function toDto(sub: Subscription): SubscriptionDto {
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
  };
}

export async function listSubscriptions(
  userId: string,
  query: ListQuery,
): Promise<SubscriptionDto[]> {
  const subs = await prisma.subscription.findMany({
    where: { userId, ...(query.status ? { status: query.status } : {}) },
  });
  const dtos = subs.map(toDto);
  const dir = query.order === "asc" ? 1 : -1;
  dtos.sort((a, b) => {
    if (query.sort === "name") return dir * a.name.localeCompare(b.name);
    if (query.sort === "nextRenewalAt")
      return dir * (a.nextRenewalAt.getTime() - b.nextRenewalAt.getTime());
    return dir * (a.monthlyCost - b.monthlyCost);
  });
  return dtos;
}

export async function getSubscription(
  userId: string,
  id: string,
): Promise<SubscriptionDetailDto> {
  const sub = await prisma.subscription.findFirst({
    where: { id, userId },
    include: { priceChanges: { orderBy: { effectiveDate: "desc" } } },
  });
  if (!sub) throw AppError.notFound("Subscription");
  return {
    ...toDto(sub),
    priceChanges: sub.priceChanges.map((pc) => ({
      id: pc.id,
      oldPrice: pc.oldPrice === null ? null : Number(pc.oldPrice),
      newPrice: Number(pc.newPrice),
      effectiveDate: pc.effectiveDate,
      source: pc.source,
      acknowledgedAt: pc.acknowledgedAt,
    })),
  };
}

export async function createSubscription(
  userId: string,
  input: CreateSubscriptionInput,
): Promise<SubscriptionDto> {
  const sub = await prisma.subscription.create({
    data: {
      userId,
      name: input.name,
      price: input.price,
      currency: input.currency,
      billingCycle: input.billingCycle,
      category: input.category,
      nextRenewalAt: input.nextRenewalAt,
      startedAt: input.startedAt ?? null,
    },
  });
  return toDto(sub);
}

export async function updateSubscription(
  userId: string,
  id: string,
  input: UpdateSubscriptionInput,
): Promise<SubscriptionDto> {
  const existing = await prisma.subscription.findFirst({ where: { id, userId } });
  if (!existing) throw AppError.notFound("Subscription");

  const newPrice = input.price;
  const priceChanged = newPrice !== undefined && !existing.price.equals(newPrice);

  const data: Prisma.SubscriptionUpdateInput = {
    name: input.name,
    price: input.price,
    currency: input.currency,
    billingCycle: input.billingCycle,
    category: input.category,
    status: input.status,
    nextRenewalAt: input.nextRenewalAt,
    startedAt: input.startedAt,
  };

  if (priceChanged) {
    data.priceChanges = {
      create: {
        oldPrice: existing.price,
        newPrice,
        effectiveDate: new Date(),
        source: "MANUAL",
      },
    };
  }

  if (input.status === "CANCELLED" && !existing.cancelledAt) {
    data.cancelledAt = new Date();
  }
  if (input.status === "ACTIVE") {
    data.cancelledAt = null;
  }

  const updated = await prisma.subscription.update({
    where: { id: existing.id },
    data,
  });
  return toDto(updated);
}

export async function deleteSubscription(userId: string, id: string): Promise<void> {
  const existing = await prisma.subscription.findFirst({
    where: { id, userId },
    select: { id: true, status: true },
  });
  if (!existing) throw AppError.notFound("Subscription");

  // Soft delete: history (charges + price changes) is preserved.
  if (existing.status !== "CANCELLED") {
    await prisma.subscription.update({
      where: { id: existing.id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
  }
}
