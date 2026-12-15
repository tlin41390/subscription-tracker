"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  createSubscriptionSchema,
  BILLING_CYCLES,
} from "@/lib/validation/subscription";
import { useToast } from "@/components/ui/ToastProvider";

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

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFieldErrors({});
    setFormError(null);

    const raw = new FormData(e.currentTarget);
    const payload = {
      name: String(raw.get("name") ?? ""),
      price: Number(raw.get("price")),
      currency: String(raw.get("currency") || "USD"),
      billingCycle: String(raw.get("billingCycle")),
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

    try {
      const res = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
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
      toast("success", `${parsed.data.name} added`);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Network error — try again",
      );
      toast("error", "Could not save subscription");
    } finally {
      setBusy(false);
    }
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
