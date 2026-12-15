import "server-only";
import OpenAI from "openai";

/**
 * OpenAI client for the chatbot. Configured entirely through env vars
 * (see README): OPENAI_API_KEY, OPENAI_MODEL (defaults to gpt-4o-mini),
 * and optionally OPENAI_BASE_URL for a compatible gateway.
 * Returns null when not configured so the chat endpoint can degrade
 * gracefully instead of crashing.
 */
export function getChatClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  return new OpenAI({
    apiKey,
    baseURL: process.env.OPENAI_BASE_URL || undefined,
    timeout: 30_000,
    maxRetries: 1,
  });
}

export const CHAT_MODEL = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
