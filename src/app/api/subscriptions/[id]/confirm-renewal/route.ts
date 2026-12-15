import { route } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { AppError } from "@/lib/errors";
import { getCurrentUserId } from "@/lib/auth";
import { confirmRenewalSchema } from "@/lib/validation/charge";
import { confirmRenewal } from "@/services/charges.service";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const userId = await getCurrentUserId();
  const { id } = await params;

  // Body is optional: absent means "renewed at the same price".
  const text = await req.text();
  let raw: unknown = {};
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw new AppError(400, "VALIDATION_ERROR", "Request body must be valid JSON");
    }
  }
  const input = confirmRenewalSchema.parse(raw);

  return ok(await confirmRenewal(userId, id, input));
});
