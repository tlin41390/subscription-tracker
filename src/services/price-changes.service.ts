import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";

export async function acknowledgePriceChange(
  userId: string,
  id: string,
): Promise<{ id: string; acknowledgedAt: Date | null }> {
  const pc = await prisma.priceChange.findFirst({
    where: { id, subscription: { userId } },
  });
  if (!pc) throw AppError.notFound("Price change");

  if (pc.acknowledgedAt) {
    return { id: pc.id, acknowledgedAt: pc.acknowledgedAt };
  }

  const updated = await prisma.priceChange.update({
    where: { id: pc.id },
    data: { acknowledgedAt: new Date() },
  });
  return { id: updated.id, acknowledgedAt: updated.acknowledgedAt };
}
