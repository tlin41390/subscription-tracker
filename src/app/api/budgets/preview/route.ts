import { route, parseJson } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { getCurrentUserId } from "@/lib/auth";
import { budgetPreviewSchema } from "@/lib/validation/budget";
import { previewBudgetImpact } from "@/services/budgets.service";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const userId = await getCurrentUserId();
  const input = await parseJson(req, budgetPreviewSchema);
  return ok(await previewBudgetImpact(userId, input));
});
