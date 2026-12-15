"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  createSubscriptionSchema,
  BILLING_CYCLES,
  SUBSCRIPTION_CATEGORIES,
} from "@/lib/validation/subscription";
import { CATEGORY_LABELS } from "@/lib/labels";
import { useToast } from "@/components/ui/ToastProvider";
import { formatMoney } from "@/lib/format";
import { budgetLabel } from "@/components/budgets/BudgetBar";
import type { BudgetImpact } from "@/services/budget-math";
import type { CreateSubscriptionInput } from "@/lib/validation/subscription";

export function AddSubscriptionForm({
  openByDefault = false,
}: {
  openByDefault?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(openByDefault);
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [warning, setWarning] = useState<{ data: CreateSubscriptionInput; impacts: BudgetImpact[] } | null>(null);

  function openWarning(data: CreateSubscriptionInput, impacts: BudgetImpact[]) {
    setWarning({ data, impacts });
  }

  /** Saves for real — called either directly (no impacts) or after the user confirms. */
  async function save(data: CreateSubscriptionInput) {
    try {
      const res = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        if (body?.error?.code === "VALIDATION_ERROR" && Array.isArray(body.error.details)) {
          const errors: Record<string, string> = {};
          for (const d of body.error.details) errors[d.path] ??= d.message;
          setFieldErrors(errors);
          return;
        }
        throw new Error(body?.error?.message ?? "Request failed");
      }
      toast("success", `${data.name} added`);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Network error — try again",
      );
      toast("error", "Could not save subscription");
    } finally {
      setBusy(false);
      setWarning(null);
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFieldErrors({});
    setFormError(null);
    setWarning(null);

    const raw = new FormData(e.currentTarget);
    const payload = {
      name: String(raw.get("name") ?? ""),
      price: Number(raw.get("price")),
      currency: String(raw.get("currency") || "USD"),
      billingCycle: String(raw.get("billingCycle")),
      category: String(raw.get("category") || "OTHER"),
      nextRenewalAt: String(raw.get("nextRenewalAt")),
    };

    const parsed = createSubscriptionSchema.safeParse(payload);
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        errors[issue.path.join(".")] ??= issue.message;
      }
      setFieldErrors(errors);
      setBusy(false);
      return;
    }

    // Courtesy check — if it fails for any reason, still save.
    try {
      const res = await fetch("/api/budgets/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: parsed.data.category,
          price: parsed.data.price,
          billingCycle: parsed.data.billingCycle,
        }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok) {
        const impacts = body.data as BudgetImpact[];
        if (impacts.length > 0) {
          openWarning(parsed.data, impacts);
          setBusy(false);
          return;
        }
      }
    } catch {
      /* budget service unavailable — proceed with the save */
    }
    await save(parsed.data);
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-expanded={false}
        aria-controls="add-subscription-panel"
        onClick={() => setOpen(true)}
        className="rounded-md bg-scu-red px-4 py-2 text-sm font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red focus-visible:ring-offset-2"
      >
        + Add subscription
      </button>
    );
  }

  return (
    <form
      id="add-subscription-panel"
      onSubmit={onSubmit}
      noValidate
      aria-labelledby="add-subscription-heading"
      className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm"
    >
      <h2 id="add-subscription-heading" className="mb-4 text-lg font-semibold">
        Add a subscription
      </h2>

      {formError && (
        <p role="alert" className="mb-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {formError}
        </p>
      )}

      {warning && (
        <div role="alertdialog" aria-label="Over budget warning" className="mb-4 rounded-md border border-amber-400 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">
            This would put you over budget
          </p>
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {warning.impacts.map((i) => (
              <li key={i.budgetId}>
                {budgetLabel(i.category)}: {formatMoney(i.projectedMonthly)} of{" "}
                {formatMoney(i.monthlyLimit)} limit (+{formatMoney(i.overBy)} over)
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => save(warning.data)}
              disabled={busy}
              className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 disabled:opacity-50"
            >
              {busy ? "Saving…" : "Save anyway"}
            </button>
            <button
              type="button"
              onClick={() => setWarning(null)}
              className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
            >
              Go back
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="sub-name" label="Name" error={fieldErrors.name}
          input={<input id="sub-name" name="name" type="text" required aria-invalid={!!fieldErrors.name} className="input" placeholder="Netflix" />}
        />
        <Field
          id="sub-price" label="Price per period (USD)" error={fieldErrors.price}
          input={<input id="sub-price" name="price" type="number" step="0.01" min="0" required aria-invalid={!!fieldErrors.price} className="input" placeholder="15.49" />}
        />
        <Field
          id="sub-cycle" label="Billing cycle" error={fieldErrors.billingCycle}
          input={
            <select id="sub-cycle" name="billingCycle" defaultValue="MONTHLY" className="input">
              {BILLING_CYCLES.map((c) => (
                <option key={c} value={c}>{CYCLE_LABEL[c]}</option>
              ))}
            </select>
          }
        />
        <Field
          id="sub-category" label="Category" error={fieldErrors.category}
          input={
            <select id="sub-category" name="category" defaultValue="OTHER" className="input">
              {SUBSCRIPTION_CATEGORIES.map((c) => (
                <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
              ))}
            </select>
          }
        />
        <Field
          id="sub-renewal" label="Next renewal date" error={fieldErrors.nextRenewalAt}
          input={<input id="sub-renewal" name="nextRenewalAt" type="date" required aria-invalid={!!fieldErrors.nextRenewalAt} className="input" />}
        />
        <Field
          id="sub-currency" label="Currency" error={fieldErrors.currency}
          input={<input id="sub-currency" name="currency" type="text" defaultValue="USD" maxLength={3} className="input" />}
        />
      </div>

      <div className="mt-6 flex gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-scu-red px-4 py-2 text-sm font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save subscription"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

const CYCLE_LABEL: Record<string, string> = {
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  SEMIANNUAL: "Semiannual",
  YEARLY: "Yearly",
};

function Field({
  id,
  label,
  error,
  input,
}: {
  id: string;
  label: string;
  error?: string;
  input: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-800">
        {label}
      </label>
      <div aria-describedby={error ? `${id}-error` : undefined}>{input}</div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
