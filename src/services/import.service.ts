import "server-only";
import { createHash } from "node:crypto";
import type { ImportBatch } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { advanceRenewal } from "@/lib/billing";
import { detectPriceChange } from "@/services/price-detection";
import type { ConfirmImportInput } from "@/lib/validation/import";

export function hashContent(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export interface ImportSummary {
  batchId: string;
  subscriptionCount: number;
  chargeCount: number;
  priceChangeCount: number;
}

/**
 * Creates one ImportBatch holding every accepted suggestion: each becomes a
 * Subscription + its full charge history (+ IMPORT price changes for any
 * step-ups in the history) in a single transaction.
 */
export async function confirmImport(
  userId: string,
  input: ConfirmImportInput,
): Promise<ImportSummary> {
  const existing = await prisma.importBatch.findFirst({
    where: { userId, contentHash: input.contentHash, status: "CONFIRMED" },
  });
  if (existing) {
    throw new AppError(
      409,
      "CONFLICT",
      "This file was already imported — undo that import first if you want to redo it",
    );
  }

  const chargeCount = input.suggestions.reduce((sum, s) => sum + s.rows.length, 0);

  return prisma.$transaction(async (tx) => {
    const batch = await tx.importBatch.create({
      data: {
        userId,
        filename: input.filename,
        contentHash: input.contentHash,
        rowCount: chargeCount,
      },
    });

    let priceChangeCount = 0;
    for (const suggestion of input.suggestions) {
      const history = [...suggestion.rows].sort(
        (a, b) => a.date.getTime() - b.date.getTime(),
      );
      const currentPrice = suggestion.price ?? history[history.length - 1].amount;

      const sub = await tx.subscription.create({
        data: {
          userId,
          name: suggestion.name,
          price: currentPrice,
          currency: "USD",
          billingCycle: suggestion.billingCycle,
          startedAt: history[0].date,
          nextRenewalAt: advanceRenewal(history[history.length - 1].date, suggestion.billingCycle),
          importBatchId: batch.id,
        },
      });

      await tx.charge.createMany({
        data: history.map((row) => ({
          subscriptionId: sub.id,
          amount: row.amount,
          currency: "USD",
          status: "PAID",
          chargedAt: row.date,
          importBatchId: batch.id,
        })),
      });

      let prev: number | null = null;
      for (const row of history) {
        const detection = detectPriceChange(
          prev === null ? null : { amount: prev },
          row.amount,
        );
        if (detection) {
          await tx.priceChange.create({
            data: {
              subscriptionId: sub.id,
              oldPrice: detection.oldPrice,
              newPrice: detection.newPrice,
              effectiveDate: row.date,
              source: "IMPORT",
            },
          });
          priceChangeCount++;
        }
        prev = row.amount;
      }
    }

    return {
      batchId: batch.id,
      subscriptionCount: input.suggestions.length,
      chargeCount,
      priceChangeCount,
    };
  });
}

export async function listBatches(userId: string, take = 10): Promise<ImportBatch[]> {
  return prisma.importBatch.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
  });
}

export async function undoImport(
  userId: string,
  batchId: string,
): Promise<{ id: string; status: string }> {
  const batch = await prisma.importBatch.findFirst({
    where: { id: batchId, userId },
  });
  if (!batch) throw AppError.notFound("Import");
  if (batch.status !== "CONFIRMED") {
    throw new AppError(409, "CONFLICT", "This import was already undone");
  }

  // Deleting the imported subscriptions cascades to their charges and
  // price changes — the batch row itself stays as an audit record.
  await prisma.$transaction([
    prisma.subscription.deleteMany({ where: { importBatchId: batch.id, userId } }),
    prisma.importBatch.update({ where: { id: batch.id }, data: { status: "UNDONE" } }),
  ]);
  return { id: batch.id, status: "UNDONE" };
}
