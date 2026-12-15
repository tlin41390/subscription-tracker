import { route, parseJson } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { getCurrentUserId } from "@/lib/auth";
import { createChargeSchema } from "@/lib/validation/charge";
import { createChargeWithDetection } from "@/services/charges.service";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const userId = await getCurrentUserId();
  const { id } = await params;
  const input = await parseJson(req, createChargeSchema);
  return ok(await createChargeWithDetection(userId, id, input), 201);
});
