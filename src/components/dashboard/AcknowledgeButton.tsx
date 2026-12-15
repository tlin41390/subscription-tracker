"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AppError } from "@/lib/errors";

export function AcknowledgeButton({ priceChangeId }: { priceChangeId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  async function acknowledge() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/price-changes/${priceChangeId}/acknowledge`, {
        method: "POST",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new AppError(
          res.status,
          body?.error?.code ?? "REQUEST_FAILED",
          body?.error?.message ?? "Could not acknowledge alert",
        );
      }
      startTransition(() => router.refresh());
    } catch (err) {
      setError(
        err instanceof AppError ? err.message : "Network error — try again",
      );
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <span className="text-xs text-red-700" role="alert">
        {error}{" "}
        <button
          type="button"
          onClick={acknowledge}
          className="underline hover:text-red-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
        >
          Retry
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={acknowledge}
      disabled={busy || pending}
      className="rounded-md border border-gray-300 bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
    >
      {busy || pending ? "Acknowledging…" : "Acknowledge"}
    </button>
  );
}
