import { route, parseJson } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { getCurrentUserId } from "@/lib/auth";
import { setBudgetSchema } from "@/lib/validation/budget";
import { listBudgets, setBudget } from "@/services/budgets.service";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const userId = await getCurrentUserId();
  return ok(await listBudgets(userId));
});

export const POST = route(async (req) => {
  const userId = await getCurrentUserId();
  const input = await parseJson(req, setBudgetSchema);
  const { budget, created } = await setBudget(userId, input);
  return ok(budget, created ? 201 : 200);
});
