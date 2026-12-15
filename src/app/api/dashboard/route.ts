import { route } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { getCurrentUserId } from "@/lib/auth";
import { getDashboard } from "@/services/dashboard.service";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const userId = await getCurrentUserId();
  return ok(await getDashboard(userId));
});
