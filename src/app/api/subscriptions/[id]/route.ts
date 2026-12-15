import { route, parseJson } from "@/lib/api/handler";
import { ok, noContent } from "@/lib/api/responses";
import { getCurrentUserId } from "@/lib/auth";
import { updateSubscriptionSchema } from "@/lib/validation/subscription";
import {
  deleteSubscription,
  getSubscription,
  updateSubscription,
} from "@/services/subscriptions.service";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const userId = await getCurrentUserId();
  const { id } = await params;
  return ok(await getSubscription(userId, id));
});

export const PATCH = route<Ctx>(async (req, { params }) => {
  const userId = await getCurrentUserId();
  const { id } = await params;
  const input = await parseJson(req, updateSubscriptionSchema);
  return ok(await updateSubscription(userId, id, input));
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const userId = await getCurrentUserId();
  const { id } = await params;
  await deleteSubscription(userId, id);
  return noContent();
});
