import "server-only";
import type { Charge, PriceChange } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { detectPriceChange } from "@/services/price-detection";
import type { CreateChargeInput } from "@/lib/validation/charge";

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

function toChargeDto(charge: Charge): ChargeDto {
  return {
    id: charge.id,
    amount: Number(charge.amount),
    currency: charge.currency,
    status: charge.status,
    chargedAt: charge.chargedAt,
  };
}
