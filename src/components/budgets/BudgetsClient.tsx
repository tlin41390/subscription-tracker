"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import { SUBSCRIPTION_CATEGORIES } from "@/lib/validation/subscription";
import { CATEGORY_LABELS } from "@/lib/labels";
import { BudgetBar } from "@/components/budgets/BudgetBar";
import type { SubscriptionCategory } from "@prisma/client";

interface BudgetView {
  id: string;
  category: SubscriptionCategory | null;
  monthlyLimit: number;
  monthlySpend: number;
  percent: number;
  over: boolean;
}

export function BudgetsClient({ initialBudgets }: { initialBudgets: BudgetView[] }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [budgets, setBudgets] = useState(initialBudgets);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/budgets");
    if (res.ok) setBudgets((await res.json()).data);
    startTransition(() => router.refresh());
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // React nulls e.currentTarget after the synchronous part of the handler,
    // so capture the form now for the post-await reset.
    const form = e.currentTarget;
    setError(null);
    const raw = new FormData(e.currentTarget);
    const category = String(raw.get("category") ?? "");
    const limit = Number(raw.get("monthlyLimit"));
    if (category === "" || raw.get("monthlyLimit") === "" || Number.isNaN(limit) || limit < 0) {
      setError("Pick a category and enter a monthly limit");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: category === "OVERALL" ? null : category,
          monthlyLimit: limit,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message ?? "Could not save budget");
      toast("success", res.status === 201 ? "Budget set" : "Budget updated");
      form.reset();
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error — try again";
      setError(message);
      toast("error", message);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    setError(null);
    try {
      const res = await fetch(`/api/budgets/${id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not delete budget");
      }
      toast("success", "Budget removed");
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error — try again";
      toast("error", message);
    }
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="set-budget-heading">
        <h2 id="set-budget-heading" className="text-lg font-semibold">
          Set a monthly limit
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Overall covers every active subscription combined; a category limit
          covers just that category. Costs are normalized to a month (yearly ÷ 12,
          weekly × 52 ÷ 12). When a save would tip a budget over, the app warns
          you first.
        </p>
        {error && (
          <p role="alert" className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <form onSubmit={onSubmit} className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="budget-category" className="mb-1 block text-sm font-medium text-gray-800">
              Scope
            </label>
            <select id="budget-category" name="category" required className="input min-w-44">
              <option value="OVERALL">Overall (all categories)</option>
              {SUBSCRIPTION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="budget-limit" className="mb-1 block text-sm font-medium text-gray-800">
              Monthly limit (USD)
            </label>
            <input
              id="budget-limit"
              name="monthlyLimit"
              type="number"
              step="0.01"
              min="0"
              required
              className="input w-32"
              placeholder="40.00"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-scu-red px-4 py-2 text-sm font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save budget"}
          </button>
        </form>
      </section>

      <section aria-labelledby="current-budgets-heading">
        <h2 id="current-budgets-heading" className="text-lg font-semibold">
          Current budgets
        </h2>
        {budgets.length === 0 ? (
          <p className="mt-3 rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600">
            No budgets yet. Set a monthly limit above to start tracking.
          </p>
        ) : (
          <ul className="mt-3 space-y-4 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            {budgets.map((b) => (
              <li key={b.id} className="flex items-center gap-4">
                <div className="flex-1">
                  <BudgetBar
                    category={b.category}
                    monthlyLimit={b.monthlyLimit}
                    monthlySpend={b.monthlySpend}
                    percent={b.percent}
                    over={b.over}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(b.id)}
                  aria-label={`Delete ${b.category ?? "overall"} budget`}
                  className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
