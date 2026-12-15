"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import { formatMoney, formatDate, CYCLE_LABELS } from "@/lib/format";
import { budgetLabel } from "@/components/budgets/BudgetBar";
import type { PendingRenewal } from "@/services/dashboard.service";
import type { BudgetImpact } from "@/services/budget-math";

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
  const [warning, setWarning] = useState<BudgetImpact[] | null>(null);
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
      setWarning(null);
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

  /** Checks budgets first; over-budget logs wait for an explicit confirm. */
  async function confirmWithBudgetCheck(newPrice: number | undefined) {
    if (newPrice === undefined) {
      await confirm(undefined);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/budgets/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          price: newPrice,
          billingCycle: renewal.billingCycle,
          subscriptionId: renewal.subscriptionId,
        }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && Array.isArray(body.data) && body.data.length > 0) {
        setWarning(body.data as BudgetImpact[]);
        setBusy(false);
        return;
      }
    } catch {
      /* courtesy check failed — proceed */
    }
    setBusy(false);
    await confirm(newPrice);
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
                confirmWithBudgetCheck(parsed);
              }}
              disabled={busy}
              className="rounded-md bg-scu-red px-3 py-1.5 text-xs font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red disabled:opacity-50"
            >
              Log it
            </button>
          </span>
        )}
      </div>
      {warning && (
        <div role="alertdialog" aria-label="Over budget warning" className="mt-3 w-full rounded-md border border-amber-400 bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-900">
            Logging this price would put you over budget
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-amber-900">
            {warning.map((i) => (
              <li key={i.budgetId}>
                {budgetLabel(i.category)}: {formatMoney(i.projectedMonthly)} of{" "}
                {formatMoney(i.monthlyLimit)} limit (+{formatMoney(i.overBy)} over)
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                const parsed = Number(price);
                setWarning(null);
                confirm(parsed);
              }}
              disabled={busy}
              className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 disabled:opacity-50"
            >
              Log anyway
            </button>
            <button
              type="button"
              onClick={() => setWarning(null)}
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
