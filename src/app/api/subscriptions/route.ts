import { route, parseJson, parseQuery } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { getCurrentUserId } from "@/lib/auth";
import { createSubscriptionSchema, listQuerySchema } from "@/lib/validation/subscription";
import {
  createSubscription,
  listSubscriptions,
} from "@/services/subscriptions.service";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const userId = await getCurrentUserId();
  const query = parseQuery(req, listQuerySchema);
  return ok(await listSubscriptions(userId, query));
});

export const POST = route(async (req) => {
  const userId = await getCurrentUserId();
  const input = await parseJson(req, createSubscriptionSchema);
  return ok(await createSubscription(userId, input), 201);
});
