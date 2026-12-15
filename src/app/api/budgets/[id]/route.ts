import { route } from "@/lib/api/handler";
import { noContent } from "@/lib/api/responses";
import { getCurrentUserId } from "@/lib/auth";
import { deleteBudget } from "@/services/budgets.service";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const userId = await getCurrentUserId();
  const { id } = await params;
  await deleteBudget(userId, id);
  return noContent();
});
