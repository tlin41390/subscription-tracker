import { route, parseJson } from "@/lib/api/handler";
import { ok } from "@/lib/api/responses";
import { AppError } from "@/lib/errors";
import { getCurrentUserId } from "@/lib/auth";
import { chatRequestSchema, RateLimiter } from "@/lib/chat-guard";
import { runChat } from "@/services/chat.service";

export const dynamic = "force-dynamic";

const limiter = new RateLimiter();

export const POST = route(async (req) => {
  const userId = await getCurrentUserId();
  if (!limiter.allow(userId)) {
    throw new AppError(429, "RATE_LIMITED", "Too many messages — wait a moment and try again");
  }
  const input = await parseJson(req, chatRequestSchema);

  try {
    return ok(await runChat(userId, input));
  } catch (error) {
    if (error instanceof Error && error.message === "CHAT_NOT_CONFIGURED") {
      throw new AppError(503, "CHAT_UNCONFIGURED", "Chat is not configured on this deployment");
    }
    if (error instanceof Error && error.message === "EMPTY_CHOICE") {
      throw new AppError(502, "UPSTREAM_ERROR", "The chat service returned an empty answer");
    }
    throw error;
  }
});
