import { route, parseJson } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { getCurrentUserId } from "@/lib/auth";
import { confirmImportSchema } from "@/lib/validation/import";
import { confirmImport } from "@/services/import.service";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const userId = await getCurrentUserId();
  const input = await parseJson(req, confirmImportSchema);
  return ok(await confirmImport(userId, input), 201);
});
