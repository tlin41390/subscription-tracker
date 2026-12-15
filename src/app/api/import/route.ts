import { route } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { AppError } from "@/lib/errors";
import { getCurrentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { deduplicateRows, parseStatementCsv } from "@/services/import-csv";
import { detectRecurring } from "@/services/import-detection";
import { hashContent, listBatches } from "@/services/import.service";

export const dynamic = "force-dynamic";

const MAX_SIZE = 2_000_000; // 2 MB

export const POST = route(async (req) => {
  const userId = await getCurrentUserId();

  const form = await req.formData().catch(() => {
    throw new AppError(400, "VALIDATION_ERROR", "Expected multipart form data with a 'file' field");
  });
  const file = form.get("file");
  if (!(file instanceof File)) {
    throw new AppError(400, "VALIDATION_ERROR", "Attach a CSV file in the 'file' field");
  }
  if (file.size > MAX_SIZE) {
    throw new AppError(400, "VALIDATION_ERROR", "File exceeds the 2 MB limit");
  }

  const text = await file.text();
  const contentHash = hashContent(text);

  const alreadyImported = await prisma.importBatch.findFirst({
    where: { userId, contentHash, status: "CONFIRMED" },
  });
  if (alreadyImported) {
    throw new AppError(
      409,
      "CONFLICT",
      "This file was already imported — undo that import first if you want to redo it",
    );
  }

  const { rows, issues } = parseStatementCsv(text);

  const { unique, duplicatesRemoved } = deduplicateRows(rows);
  const suggestions = detectRecurring(unique);

  return ok({
    filename: file.name,
    contentHash,
    rowsParsed: rows.length,
    duplicatesRemoved,
    issues,
    rows: rows.map((r) => ({ date: r.date, description: r.description, amount: r.amount })),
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

export const GET = route(async () => {
  const userId = await getCurrentUserId();
  return ok(await listBatches(userId));
});
