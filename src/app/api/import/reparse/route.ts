import { route, parseJson } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { AppError } from "@/lib/errors";
import { getCurrentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { reparseSchema } from "@/lib/validation/import";
import { deduplicateRows } from "@/services/import-csv";
import { detectRecurring } from "@/services/import-detection";

export const dynamic = "force-dynamic";

/**
 * Re-runs duplicate removal + recurring detection over user-corrected rows
 * from a reconciled upload. Same response shape as the upload endpoint
 * (minus issues — every row here already parsed and validated).
 */
export const POST = route(async (req) => {
  const userId = await getCurrentUserId();
  const input = await parseJson(req, reparseSchema);

  const alreadyImported = await prisma.importBatch.findFirst({
    where: { userId, contentHash: input.contentHash, status: "CONFIRMED" },
  });
  if (alreadyImported) {
    throw new AppError(
      409,
      "CONFLICT",
      "This file was already imported — undo that import first if you want to redo it",
    );
  }

  const parsed = input.rows.map((r) => ({ ...r, date: new Date(r.date) }));
  const { unique, duplicatesRemoved } = deduplicateRows(parsed);
  const suggestions = detectRecurring(unique);

  return ok({
    filename: input.filename,
    contentHash: input.contentHash,
    rowsParsed: parsed.length,
    duplicatesRemoved,
    issues: [],
    rows: parsed.map((r) => ({ date: r.date, description: r.description, amount: r.amount })),
    suggestions: suggestions.map((s) => ({
      merchant: s.merchant,
      suggestedName: s.merchant.charAt(0).toUpperCase() + s.merchant.slice(1),
      amount: s.amount,
      billingCycle: s.billingCycle,
      charges: s.charges,
      firstDate: s.firstDate,
      lastDate: s.lastDate,
      singleCharge: s.singleCharge,
      history: s.history.map((h) => ({ date: h.date, amount: h.amount })),
    })),
  });
});
