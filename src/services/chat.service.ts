import "server-only";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { getChatClient, CHAT_MODEL } from "@/lib/ai";
import { buildSystemPrompt } from "@/lib/chat-prompt";
import { CHAT_MAX_TOOL_ROUNDS } from "@/lib/chat-guard";
import { CHAT_TOOLS, executeChatTool } from "@/services/chat-tools";
import type { ToolCallRecord } from "@/services/chat-tools";
import type { ChatRequestInput } from "@/lib/chat-guard";

export interface ChatAnswer {
  reply: string;
  toolCalls: ToolCallRecord[];
}

/**
 * Runs the tool-calling loop for one user message. The model may call the
 * read-only tools (max CHAT_MAX_TOOL_ROUNDS rounds); everything else is a
 * plain completion. History and data are scoped to the signed-in user.
 */
export async function runChat(userId: string, input: ChatRequestInput): Promise<ChatAnswer> {
  const client = getChatClient();
  if (!client) {
    throw new Error("CHAT_NOT_CONFIGURED");
  }

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: buildSystemPrompt() },
    ...input.history.map((h) => ({ role: h.role, content: h.content }) as ChatCompletionMessageParam),
    { role: "user", content: input.message },
  ];

  const tools = CHAT_TOOLS.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  const toolCalls: ToolCallRecord[] = [];

  for (let round = 0; round < CHAT_MAX_TOOL_ROUNDS; round++) {
    const response = await client.chat.completions.create({
      model: CHAT_MODEL,
      messages,
      tools,
      tool_choice: "auto",
      temperature: 0.2,
    });

    const choice = response.choices[0]?.message;
    if (!choice) throw new Error("EMPTY_CHOICE");

    if (choice.tool_calls && choice.tool_calls.length > 0) {
      messages.push(choice as ChatCompletionMessageParam);
      for (const call of choice.tool_calls) {
        if (call.type !== "function") continue;
        let result: unknown;
        try {
          result = await executeChatTool(userId, call.function.name, call.function.arguments);
        } catch (error) {
          // Tool errors go back to the model as data — the loop continues
          // and the model can tell the user the lookup failed.
          result = {
            error:
              error instanceof Error && error.message === "CHAT_NOT_CONFIGURED"
                ? "Tool unavailable"
                : error instanceof Error
                  ? "Lookup failed — check the subscription id"
                  : "Lookup failed",
          };
        }
        toolCalls.push({ name: call.function.name, args: call.function.arguments });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(result).slice(0, 20_000),
        });
      }
      continue;
    }

    return { reply: choice.content?.trim() || "I could not produce an answer.", toolCalls };
  }

  return {
    reply: "I needed too many lookups to answer that. Try narrowing the question (for example, ask about one subscription).",
    toolCalls,
  };
}
