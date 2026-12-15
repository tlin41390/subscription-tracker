import { route } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { getCurrentUserId } from "@/lib/auth";
import { undoImport } from "@/services/import.service";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (_req, { params }) => {
  const userId = await getCurrentUserId();
  const { id } = await params;
  return ok(await undoImport(userId, id));
});
