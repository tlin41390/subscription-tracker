import { z } from "zod";

/**
 * Guard rails for the chatbot endpoint — pure and unit-testable.
 * The chat is strictly read-only Q&A over the signed-in user's own
 * subscription data; these limits are the first layer of that.
 */

export const CHAT_MAX_MESSAGE_CHARS = 1000;
// History turns are advisory context: over-long entries (e.g. a long
// markdown-table answer) are truncated, never rejected — otherwise the
// follow-up question in the same thread would always fail validation.
export const CHAT_HISTORY_TURN_CHARS = 4000;
export const CHAT_MAX_HISTORY_MESSAGES = 12; // alternating user/assistant turns
export const CHAT_MAX_TOOL_ROUNDS = 5;
export const CHAT_RATE_LIMIT = 10; // requests
export const CHAT_RATE_WINDOW_MS = 60_000; // per minute

export const chatRequestSchema = z.object({
  message: z
    .string("Message must be text")
    .trim()
    .min(1, "Message cannot be empty")
    .max(CHAT_MAX_MESSAGE_CHARS, `Message is limited to ${CHAT_MAX_MESSAGE_CHARS} characters`),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z
          .string()
          .max(100_000, "History turn is unreasonably long")
          .transform((t) => t.slice(0, CHAT_HISTORY_TURN_CHARS)),
      }),
    )
    .max(CHAT_MAX_HISTORY_MESSAGES, "Conversation is too long — start a new chat"),
});

export type ChatRequestInput = z.output<typeof chatRequestSchema>;

/** Sliding-window per-user rate limiter (in-memory; per server instance). */
export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number = CHAT_RATE_LIMIT,
    private readonly windowMs: number = CHAT_RATE_WINDOW_MS,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Returns true when the request is allowed. */
  allow(key: string): boolean {
    const nowMs = this.now();
    const windowStart = nowMs - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > windowStart);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(nowMs);
    this.hits.set(key, recent);
    return true;
  }
}
