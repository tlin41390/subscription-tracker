"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import { formatMoney, formatDate, CYCLE_LABELS } from "@/lib/format";
import type { PendingRenewal } from "@/services/dashboard.service";

export function RenewalPromptCard({ renewals }: { renewals: PendingRenewal[] }) {
  if (renewals.length === 0) return null;
  return (
    <section
      aria-labelledby="renewals-heading"
      className="rounded-lg border border-yellow-300 bg-yellow-50 p-6"
    >
      <h2 id="renewals-heading" className="text-lg font-semibold text-yellow-800">
        Confirm renewals
      </h2>
      <p className="mt-1 text-sm text-gray-700">
        These renewals came due but no charge has been logged. Confirming keeps
        your price history (and alerts) accurate.
      </p>
      <ul className="mt-4 space-y-3">
        {renewals.map((renewal) => (
          <RenewalRow key={renewal.subscriptionId} renewal={renewal} />
        ))}
      </ul>
    </section>
  );
}

function RenewalRow({ renewal }: { renewal: PendingRenewal }) {
  const router = useRouter();
  const toast = useToast();
  const [askingPrice, setAskingPrice] = useState(false);
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  async function confirm(newPrice?: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/subscriptions/${renewal.subscriptionId}/confirm-renewal`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: newPrice === undefined ? undefined : JSON.stringify({ newPrice }),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error?.message ?? "Could not confirm renewal");
      }
      toast(
        "success",
        body?.data?.priceChange
          ? `${renewal.name}: price increase detected — alert created`
          : `${renewal.name}: renewal logged`,
      );
      setAskingPrice(false);
      setPrice("");
      startTransition(() => router.refresh());
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Network error — try again";
      setError(message);
      toast("error", message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-yellow-300 bg-white px-4 py-3">
      <div>
        <p className="text-sm font-medium">
          {renewal.name} — renewal was due {formatDate(renewal.dueAt)}
        </p>
        <p className="text-xs text-gray-600">
          currently {formatMoney(renewal.currentPrice)} /{" "}
          {CYCLE_LABELS[renewal.billingCycle]}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {error && (
          <span role="alert" className="text-xs text-red-700">
            {error}
          </span>
        )}
        <button
          type="button"
          onClick={() => confirm(undefined)}
          disabled={busy}
          className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red disabled:opacity-50"
        >
          {busy ? "Logging…" : "Charged at same price"}
        </button>
        <button
          type="button"
          aria-expanded={askingPrice}
          aria-controls={`renewal-price-${renewal.subscriptionId}`}
          onClick={() => setAskingPrice((v) => !v)}
          disabled={busy}
          className="rounded-md border border-scu-red bg-white px-3 py-1.5 text-xs font-medium text-scu-red hover:bg-scu-red-light focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red disabled:opacity-50"
        >
          Price changed
        </button>
        {askingPrice && (
          <span id={`renewal-price-${renewal.subscriptionId}`} className="flex items-center gap-2">
            <label htmlFor={`renewal-price-input-${renewal.subscriptionId}`} className="text-xs text-gray-700">
              New price
            </label>
            <input
              id={`renewal-price-input-${renewal.subscriptionId}`}
              name="newPrice"
              type="number"
              step="0.01"
              min="0"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="input w-24"
              placeholder="17.99"
            />
            <button
              type="button"
              onClick={() => {
                const parsed = Number(price);
                if (price.trim() === "" || Number.isNaN(parsed) || parsed < 0) {
                  setError("Enter the new price first");
                  return;
                }
                confirm(parsed);
              }}
              disabled={busy}
              className="rounded-md bg-scu-red px-3 py-1.5 text-xs font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red disabled:opacity-50"
            >
              Log it
            </button>
          </span>
        )}
      </div>
    </li>
  );
}
