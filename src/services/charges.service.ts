import "server-only";
import type { Charge, PriceChange } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { advanceRenewal } from "@/lib/billing";
import { detectPriceChange } from "@/services/price-detection";
import type {
  ConfirmRenewalInput,
  CreateChargeInput,
} from "@/lib/validation/charge";

export interface ChargeDto {
  id: string;
  amount: number;
  currency: string;
  status: Charge["status"];
  chargedAt: Date;
}

export interface ChargeWithDetection {
  charge: ChargeDto;
  priceChange: {
    id: string;
    oldPrice: number;
    newPrice: number;
    effectiveDate: Date;
  } | null;
}

export async function createChargeWithDetection(
  userId: string,
  subscriptionId: string,
  input: CreateChargeInput,
): Promise<ChargeWithDetection> {
  const sub = await prisma.subscription.findFirst({
    where: { id: subscriptionId, userId },
    select: { id: true, currency: true },
  });
  if (!sub) throw AppError.notFound("Subscription");

  return prisma.$transaction(async (tx) => {
    // Prior charge = most recent one dated on or before the new charge, so a
    // backdated charge compares against its actual point-in-time predecessor.
    const prior = await tx.charge.findFirst({
      where: { subscriptionId: sub.id, chargedAt: { lte: input.chargedAt } },
      orderBy: [{ chargedAt: "desc" }, { createdAt: "desc" }],
      select: { amount: true },
    });

    const charge = await tx.charge.create({
      data: {
        subscriptionId: sub.id,
        amount: input.amount,
        currency: input.currency ?? sub.currency,
        status: input.status,
        chargedAt: input.chargedAt,
      },
    });

    const detection = detectPriceChange(
      prior ? { amount: Number(prior.amount) } : null,
      input.amount,
    );

    let priceChange: PriceChange | null = null;
    if (detection) {
      priceChange = await tx.priceChange.create({
        data: {
          subscriptionId: sub.id,
          oldPrice: detection.oldPrice,
          newPrice: detection.newPrice,
          effectiveDate: charge.chargedAt,
          source: "DETECTED",
        },
      });
    }

    return {
      charge: toChargeDto(charge),
      priceChange: priceChange
        ? {
            id: priceChange.id,
            oldPrice: Number(priceChange.oldPrice),
            newPrice: Number(priceChange.newPrice),
            effectiveDate: priceChange.effectiveDate,
          }
        : null,
    };
  });
}

export async function listCharges(
  userId: string,
  subscriptionId: string,
  take = 24,
): Promise<ChargeDto[]> {
  const charges = await prisma.charge.findMany({
    where: { subscription: { id: subscriptionId, userId } },
    orderBy: [{ chargedAt: "desc" }, { createdAt: "desc" }],
    take,
  });
  return charges.map(toChargeDto);
}

export async function confirmRenewal(
  userId: string,
  subscriptionId: string,
  input: ConfirmRenewalInput,
): Promise<{
  charge: ChargeDto;
  priceChange: ChargeWithDetection["priceChange"];
  subscription: { price: number; nextRenewalAt: Date };
}> {
  return prisma.$transaction(async (tx) => {
    const sub = await tx.subscription.findFirst({
      where: { id: subscriptionId, userId },
    });
    if (!sub) throw AppError.notFound("Subscription");
    if (sub.status !== "ACTIVE") {
      throw new AppError(
        409,
        "CONFLICT",
        "Only active subscriptions can confirm renewals",
      );
    }
    const now = new Date();
    if (sub.nextRenewalAt >= now) {
      throw new AppError(
        409,
        "CONFLICT",
        "Renewal date has not passed yet — nothing to confirm",
      );
    }

    const prior = await tx.charge.findFirst({
      where: { subscriptionId: sub.id, chargedAt: { lte: sub.nextRenewalAt } },
      orderBy: [{ chargedAt: "desc" }, { createdAt: "desc" }],
      select: { amount: true },
    });

    const amount = input.newPrice ?? Number(sub.price);
    const charge = await tx.charge.create({
      data: {
        subscriptionId: sub.id,
        amount,
        currency: sub.currency,
        status: "PAID",
        chargedAt: sub.nextRenewalAt,
      },
    });

    const detection = detectPriceChange(
      prior ? { amount: Number(prior.amount) } : null,
      amount,
    );

    let priceChange: PriceChange | null = null;
    if (detection) {
      priceChange = await tx.priceChange.create({
        data: {
          subscriptionId: sub.id,
          oldPrice: detection.oldPrice,
          newPrice: detection.newPrice,
          effectiveDate: sub.nextRenewalAt,
          source: "DETECTED",
        },
      });
    }

    const updated = await tx.subscription.update({
      where: { id: sub.id },
      data: {
        price: input.newPrice,
        nextRenewalAt: advanceRenewal(sub.nextRenewalAt, sub.billingCycle),
      },
    });

    return {
      charge: toChargeDto(charge),
      priceChange: priceChange
        ? {
            id: priceChange.id,
            oldPrice: Number(priceChange.oldPrice),
            newPrice: Number(priceChange.newPrice),
            effectiveDate: priceChange.effectiveDate,
          }
        : null,
      subscription: {
        price: Number(updated.price),
        nextRenewalAt: updated.nextRenewalAt,
      },
    };
  });
}

function toChargeDto(charge: Charge): ChargeDto {
  return {
    id: charge.id,
    amount: Number(charge.amount),
    currency: charge.currency,
    status: charge.status,
    chargedAt: charge.chargedAt,
  };
}
