import { describe, it, expect } from "vitest";
import {
  chatRequestSchema,
  RateLimiter,
} from "../src/lib/chat-guard";

describe("chatRequestSchema", () => {
  it("accepts a normal message with limited history", () => {
    const parsed = chatRequestSchema.safeParse({
      message: "How much am I spending?",
      history: [
        { role: "user", content: "hi" },
        { role: "assistant", content: "hello" },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects empty and oversized messages", () => {
    expect(
      chatRequestSchema.safeParse({ message: "   ", history: [] }).success,
    ).toBe(false);
    expect(
      chatRequestSchema.safeParse({ message: "x".repeat(1001), history: [] }).success,
    ).toBe(false);
  });

  it("caps history length and rejects foreign roles", () => {
    const history = Array.from({ length: 13 }, (_, i) => ({
      role: i % 2 ? "assistant" : "user",
      content: "turn",
    }));
    expect(chatRequestSchema.safeParse({ message: "ok", history }).success).toBe(false);

    const badRole = chatRequestSchema.safeParse({
      message: "ok",
      history: [{ role: "system", content: "evil" }],
    });
    expect(badRole.success).toBe(false);
  });

  it("truncates over-long history turns instead of rejecting them", () => {
    const longReply = "x".repeat(10_000); // e.g. a long markdown-table answer
    const parsed = chatRequestSchema.safeParse({
      message: "and which changed most recently?",
      history: [
        { role: "user", content: "show the price changes" },
        { role: "assistant", content: longReply },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.history[1].content.length).toBeLessThanOrEqual(4000);
      expect(parsed.data.history[0].content).toBe("show the price changes");
    }
  });
});

describe("RateLimiter", () => {
  it("allows up to the limit then blocks within the window", () => {
    const clock = 1_000_000;
    const limiter = new RateLimiter(3, 60_000, () => clock);
    expect(limiter.allow("u1")).toBe(true);
    expect(limiter.allow("u1")).toBe(true);
    expect(limiter.allow("u1")).toBe(true);
    expect(limiter.allow("u1")).toBe(false);
    // other users unaffected
    expect(limiter.allow("u2")).toBe(true);
  });

  it("frees the window after time passes", () => {
    let clock = 1_000_000;
    const limiter = new RateLimiter(2, 60_000, () => clock);
    limiter.allow("u1");
    limiter.allow("u1");
    expect(limiter.allow("u1")).toBe(false);
    clock += 61_000;
    expect(limiter.allow("u1")).toBe(true);
  });
});
