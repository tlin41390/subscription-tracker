"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useToast } from "@/components/ui/ToastProvider";

interface Turn {
  role: "user" | "assistant";
  content: string;
}

interface ChatResponse {
  reply: string;
  toolCalls: { name: string; args: string }[];
}

const SUGGESTIONS = [
  "Summarize my subscription spending",
  "Which prices went up and when?",
  "What renews in the next 60 days?",
  "Am I over any budget?",
];

export function ChatClient() {
  const toast = useToast();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "nearest" });
  }, [turns, busy]);

  async function send(message: string) {
    const trimmed = message.trim();
    if (!trimmed || busy) return;
    setError(null);
    setInput("");
    const history = turns.slice(-12).map(({ role, content }) => ({ role, content }));
    setTurns((t) => [...t, { role: "user", content: trimmed }]);
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, history }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const details: { path: string; message: string }[] | undefined =
          body?.error?.details;
        const detailText = details
          ?.map((d) => `${d.path ? `${d.path}: ` : ""}${d.message}`)
          .join("; ");
        throw new Error(
          [body?.error?.message ?? "The assistant could not answer", detailText]
            .filter(Boolean)
            .join(" — "),
        );
      }
      const data = body.data as ChatResponse;
      setTurns((t) => [...t, { role: "assistant", content: data.reply }]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error — try again";
      setError(message);
      toast("error", message);
      setTurns((t) => [...t, { role: "assistant", content: "Sorry — something went wrong. Please try again." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-[65vh] flex-col rounded-lg border border-gray-200 bg-white shadow-sm">
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {turns.length === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-gray-600">
              Ask about your subscriptions — spending, price changes, renewals,
              budgets. I can only look, never change anything, and I only see
              your own data.
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  disabled={busy}
                  className="rounded-full border border-scu-red bg-white px-3 py-1.5 text-xs font-medium text-scu-red hover:bg-scu-red-light focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn, i) => (
          <div
            key={i}
            className={`flex ${turn.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                turn.role === "user"
                  ? "whitespace-pre-wrap rounded-br-sm bg-scu-red text-white"
                  : "chat-markdown rounded-bl-sm bg-gray-100 text-gray-900"
              }`}
            >
              {turn.role === "user" ? turn.content : (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    table: (props) => (
                      <table className="my-2 w-full border-collapse text-left text-xs" {...props} />
                    ),
                    th: (props) => (
                      <th
                        className="border border-gray-300 bg-gray-200 px-2 py-1 font-semibold"
                        {...props}
                      />
                    ),
                    td: (props) => (
                      <td className="border border-gray-300 px-2 py-1 align-top" {...props} />
                    ),
                    ul: (props) => <ul className="my-1.5 list-disc space-y-0.5 pl-5" {...props} />,
                    ol: (props) => <ol className="my-1.5 list-decimal space-y-0.5 pl-5" {...props} />,
                    p: (props) => <p className="my-1 first:mt-0 last:mb-0" {...props} />,
                    a: (props) => (
                      <a
                        className="text-scu-red underline focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                        target="_blank"
                        rel="noopener noreferrer"
                        {...props}
                      />
                    ),
                  }}
                >
                  {turn.content}
                </ReactMarkdown>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-sm bg-gray-100 px-4 py-2.5 text-sm text-gray-500">
              Checking your data…
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex items-center gap-2 border-t border-gray-200 p-3"
      >
        <label htmlFor="chat-input" className="sr-only">
          Ask about your subscriptions
        </label>
        <input
          id="chat-input"
          type="text"
          value={input}
          maxLength={1000}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. How much am I spending on streaming per month?"
          className="input flex-1"
          autoComplete="off"
        />
        <button
          type="submit"
          disabled={busy || input.trim() === ""}
          className="rounded-md bg-scu-red px-4 py-2 text-sm font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red focus-visible:ring-offset-2 disabled:opacity-50"
        >
          Send
        </button>
      </form>
      {error && (
        <p role="alert" className="px-4 pb-3 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
