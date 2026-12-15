"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import { formatDate, CYCLE_LABELS } from "@/lib/format";
import { BILLING_CYCLES } from "@/lib/validation/subscription";
import type { MerchantSuggestion } from "@/services/import-detection";

interface SuggestionView extends MerchantSuggestion {
  accepted: boolean;
  editedName: string;
  editedPrice: string;
}

interface BatchView {
  id: string;
  filename: string;
  rowCount: number;
  status: string;
  createdAt: string;
}

interface UploadData {
  filename: string;
  contentHash: string;
  rowsParsed: number;
  duplicatesRemoved: number;
  issues: { rowNumber: number; fields: { date: string; description: string; amount: string }; message: string }[];
  rows: { date: string; description: string; amount: number }[];
  suggestions: MerchantSuggestion[];
}

interface ReconcileState {
  filename: string;
  contentHash: string;
  rows: { date: string; description: string; amount: number }[];
  issues: { rowNumber: number; fields: { date: string; description: string; amount: string }; message: string }[];
  edits: Record<number, { date: string; description: string; amount: string }>;
  skipped: number[];
}

export function ImportClient({ initialBatches }: { initialBatches: BatchView[] }) {
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [batches, setBatches] = useState(initialBatches);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<UploadData | null>(null);
  const [views, setViews] = useState<SuggestionView[]>([]);
  const [reconcile, setReconcile] = useState<ReconcileState | null>(null);

  async function refreshBatches() {
    const res = await fetch("/api/import");
    if (res.ok) setBatches((await res.json()).data);
  }

  function adoptParsed(data: UploadData) {
    setReview(data);
    setViews(
      data.suggestions.map((s) => ({
        ...s,
        accepted: !s.singleCharge,
        editedName: s.merchant.charAt(0).toUpperCase() + s.merchant.slice(1),
        editedPrice: s.amount.toFixed(2),
      })),
    );
  }

  async function onUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setReconcile(null);
    setReview(null);
    const file = new FormData(e.currentTarget).get("file");
    if (!(file instanceof File) || file.size === 0) {
      setError("Choose a CSV file first");
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/import", { method: "POST", body });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error?.message ?? "Upload failed");
      const data = payload.data as UploadData;
      if (data.issues.length > 0) {
        setReconcile({
          filename: data.filename,
          contentHash: data.contentHash,
          rows: data.rows,
          issues: data.issues,
          edits: Object.fromEntries(
            data.issues.map((issue) => [issue.rowNumber, { ...issue.fields }]),
          ),
          skipped: [],
        });
        toast("success", `Parsed ${data.rowsParsed} rows — ${data.issues.length} row(s) need attention`);
      } else {
        adoptParsed(data);
        toast(
          "success",
          `Parsed ${data.rowsParsed} rows — ${data.suggestions.length} merchant pattern(s) found`,
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error — try again";
      setError(message);
      toast("error", message);
    } finally {
      setUploading(false);
    }
  }

  async function onRecheck() {
    if (!reconcile) return;
    setError(null);
    const fixed = reconcile.issues
      .filter((issue) => !reconcile.skipped.includes(issue.rowNumber))
      .map((issue) => {
        const edit = reconcile.edits[issue.rowNumber];
        // Debits are money out — store charges as positive amounts, like the parser.
        const amount = Math.abs(Number(edit.amount.replace(/[$,]/g, "")));
        return {
          rowNumber: issue.rowNumber,
          row: {
            date: edit.date,
            description: edit.description,
            amount: Number.isNaN(amount) ? null : amount,
          },
        };
      });
    const badAmount = fixed.find((f) => f.row.amount === null);
    if (badAmount) {
      setError(`Row ${badAmount.rowNumber}: amount "${reconcile.edits[badAmount.rowNumber].amount}" is not a number`);
      return;
    }
    const bodyRows = [
      ...reconcile.rows,
      ...fixed.map((f) => ({ date: f.row.date, description: f.row.description, amount: f.row.amount as number })),
    ];
    if (bodyRows.length === 0) {
      setError("Every row was skipped — nothing left to import. Upload a different file or cancel.");
      return;
    }
    setRechecking(true);
    try {
      const res = await fetch("/api/import/reparse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: reconcile.filename,
          contentHash: reconcile.contentHash,
          rows: bodyRows,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error?.message ?? "Re-check failed");
      const data = payload.data as UploadData;
      setReconcile(null);
      adoptParsed(data);
      toast(
        "success",
        `Re-checked ${data.rowsParsed + reconcile.skipped.length} rows — ${data.suggestions.length} merchant pattern(s) found`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error — try again";
      setError(message);
      toast("error", message);
    } finally {
      setRechecking(false);
    }
  }

  async function onConfirm() {
    if (!review) return;
    setError(null);
    const accepted = views.filter((v) => v.accepted);
    if (accepted.length === 0) {
      setError("Accept at least one suggestion, or start over");
      return;
    }
    setConfirming(true);
    try {
      const res = await fetch("/api/import/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: review.filename,
          contentHash: review.contentHash,
          suggestions: accepted.map((v) => ({
            merchant: v.merchant,
            name: v.editedName,
            billingCycle: v.billingCycle ?? "MONTHLY",
            price: Number(v.editedPrice) || undefined,
            rows: v.history.map((h) => ({
              date: h.date instanceof Date ? h.date.toISOString() : h.date,
              amount: h.amount,
            })),
          })),
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error?.message ?? "Import failed");
      toast(
        "success",
        `Imported ${payload.data.chargeCount} charges across ${payload.data.subscriptionCount} subscriptions (${payload.data.priceChangeCount} price change(s) found)`,
      );
      setReview(null);
      setViews([]);
      await refreshBatches();
      startTransition(() => router.refresh());
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error — try again";
      setError(message);
      toast("error", message);
    } finally {
      setConfirming(false);
    }
  }

  async function onUndo(batchId: string) {
    setError(null);
    try {
      const res = await fetch(`/api/import/${batchId}/undo`, { method: "POST" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error?.message ?? "Undo failed");
      toast("success", "Import undone — its subscriptions and charges were removed");
      await refreshBatches();
      startTransition(() => router.refresh());
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error — try again";
      toast("error", message);
    }
  }

  if (reconcile) {
    const active = reconcile.issues.filter((i) => !reconcile.skipped.includes(i.rowNumber));
    return (
      <section aria-labelledby="reconcile-heading">
        <h2 id="reconcile-heading" className="text-lg font-semibold">
          Fix rows that couldn&apos;t be parsed
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          {reconcile.rows.length} row(s) parsed fine and are kept. Fix each
          problem row below or skip it — then re-check to see the detected
          suggestions.
        </p>

        {error && (
          <p role="alert" className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}

        <ul className="mt-4 space-y-3">
          {active.map((issue) => {
            const edit = reconcile.edits[issue.rowNumber];
            return (
              <li key={issue.rowNumber} className="rounded-lg border border-yellow-300 bg-yellow-50 p-4">
                <p className="text-sm font-medium text-yellow-900">{issue.message}</p>
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div>
                    <label htmlFor={`date-${issue.rowNumber}`} className="mb-1 block text-xs font-medium text-gray-600">
                      Date
                    </label>
                    <input
                      id={`date-${issue.rowNumber}`}
                      type="text"
                      value={edit.date}
                      onChange={(e) =>
                        setReconcile((r) =>
                          r ? {
                            ...r,
                            edits: { ...r.edits, [issue.rowNumber]: { ...edit, date: e.target.value } },
                          } : r,
                        )
                      }
                      className="input w-36"
                    />
                  </div>
                  <div>
                    <label htmlFor={`desc-${issue.rowNumber}`} className="mb-1 block text-xs font-medium text-gray-600">
                      Description
                    </label>
                    <input
                      id={`desc-${issue.rowNumber}`}
                      type="text"
                      value={edit.description}
                      onChange={(e) =>
                        setReconcile((r) =>
                          r ? {
                            ...r,
                            edits: { ...r.edits, [issue.rowNumber]: { ...edit, description: e.target.value } },
                          } : r,
                        )
                      }
                      className="input w-56"
                    />
                  </div>
                  <div>
                    <label htmlFor={`amount-${issue.rowNumber}`} className="mb-1 block text-xs font-medium text-gray-600">
                      Amount
                    </label>
                    <input
                      id={`amount-${issue.rowNumber}`}
                      type="text"
                      value={edit.amount}
                      onChange={(e) =>
                        setReconcile((r) =>
                          r ? {
                            ...r,
                            edits: { ...r.edits, [issue.rowNumber]: { ...edit, amount: e.target.value } },
                          } : r,
                        )
                      }
                      className="input w-28"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setReconcile((r) =>
                        r ? { ...r, skipped: [...r.skipped, issue.rowNumber] } : r,
                      )
                    }
                    className="rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                  >
                    Skip row
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {reconcile.skipped.length > 0 && (
          <p className="mt-3 text-sm text-gray-600">
            Skipped {reconcile.skipped.length} row(s)
            {reconcile.skipped.length > 0 && (
              <button
                type="button"
                onClick={() => setReconcile((r) => (r ? { ...r, skipped: [] } : r))}
                className="ml-2 text-scu-red underline hover:text-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
              >
                restore all
              </button>
            )}
          </p>
        )}

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onRecheck}
            disabled={rechecking}
            className="rounded-md bg-scu-red px-4 py-2 text-sm font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {rechecking ? "Re-checking…" : "Re-check rows"}
          </button>
          <button
            type="button"
            onClick={() => setReconcile(null)}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
          >
            Cancel
          </button>
        </div>
      </section>
    );
  }

  if (review) {
    const acceptedCount = views.filter((v) => v.accepted).length;
    return (
      <section aria-labelledby="review-heading">
        <h2 id="review-heading" className="text-lg font-semibold">
          Review suggestions
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          {review.rowsParsed} rows parsed from{" "}
          <strong>{review.filename}</strong>
          {review.duplicatesRemoved > 0 &&
            ` · ${review.duplicatesRemoved} duplicate row(s) removed`}
          . Accept creates the subscription, its full charge history, and any
          price changes the history reveals.
        </p>

        {error && (
          <p role="alert" className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}

        <ul className="mt-4 space-y-3">
          {views.map((view, index) => (
            <li
              key={view.merchant}
              className={`rounded-lg border bg-white p-4 shadow-sm ${
                view.accepted ? "border-scu-red" : "border-gray-200"
              }`}
            >
              <div className="flex flex-wrap items-start gap-3">
                <input
                  id={`accept-${view.merchant}`}
                  type="checkbox"
                  checked={view.accepted}
                  aria-label={`Import ${view.merchant}`}
                  onChange={(e) =>
                    setViews((vs) =>
                      vs.map((v, i) => (i === index ? { ...v, accepted: e.target.checked } : v)),
                    )
                  }
                  className="mt-1 h-4 w-4"
                />
                <div className="min-w-48 flex-1">
                  <label
                    htmlFor={`name-${view.merchant}`}
                    className="mb-1 block text-xs font-medium text-gray-600"
                  >
                    Subscription name
                  </label>
                  <input
                    id={`name-${view.merchant}`}
                    type="text"
                    value={view.editedName}
                    onChange={(e) =>
                      setViews((vs) =>
                        vs.map((v, i) => (i === index ? { ...v, editedName: e.target.value } : v)),
                      )
                    }
                    className="input"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`cycle-${view.merchant}`}
                    className="mb-1 block text-xs font-medium text-gray-600"
                  >
                    Billing cycle
                  </label>
                  <select
                    id={`cycle-${view.merchant}`}
                    value={view.billingCycle ?? "MONTHLY"}
                    onChange={(e) =>
                      setViews((vs) =>
                        vs.map((v, i) =>
                          i === index ? { ...v, billingCycle: e.target.value as never } : v,
                        ),
                      )
                    }
                    className="input"
                  >
                    {BILLING_CYCLES.map((c) => (
                      <option key={c} value={c}>
                        {CYCLE_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor={`price-${view.merchant}`}
                    className="mb-1 block text-xs font-medium text-gray-600"
                  >
                    Current price
                  </label>
                  <input
                    id={`price-${view.merchant}`}
                    type="number"
                    step="0.01"
                    min="0"
                    value={view.editedPrice}
                    onChange={(e) =>
                      setViews((vs) =>
                        vs.map((v, i) => (i === index ? { ...v, editedPrice: e.target.value } : v)),
                      )
                    }
                    className="input w-28"
                  />
                </div>
                <div className="text-xs text-gray-600">
                  <p>
                    {view.charges} charge(s), {formatDate(view.firstDate)} →{" "}
                    {formatDate(view.lastDate)}
                  </p>
                  {view.singleCharge && (
                    <p className="mt-1 rounded border border-yellow-300 bg-yellow-50 px-2 py-1 text-yellow-800">
                      Only one charge — may not be a subscription
                    </p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirming || acceptedCount === 0}
            className="rounded-md bg-scu-red px-4 py-2 text-sm font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {confirming ? "Importing…" : `Import ${acceptedCount} selected`}
          </button>
          <button
            type="button"
            onClick={() => {
              setReview(null);
              setViews([]);
            }}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
          >
            Cancel
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="upload-heading">
        <h2 id="upload-heading" className="text-lg font-semibold">
          Upload a bank statement
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          CSV with <code>date</code>, <code>description</code> and{" "}
          <code>amount</code> columns (2 MB max). We detect merchants that
          recur about every 7, 30 or 365 days and suggest subscriptions —
          nothing is saved until you review and accept. Rows that can&apos;t be
          parsed are flagged so you can fix or skip them.
        </p>
        {error && (
          <p role="alert" className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <form onSubmit={onUpload} className="mt-4 flex flex-wrap items-center gap-3">
          <label
            htmlFor="csv-file"
            className="mb-0 block text-sm font-medium text-gray-800"
          >
            Statement CSV
          </label>
          <input
            id="csv-file"
            name="file"
            type="file"
            accept=".csv,text/csv"
            required
            className="input max-w-xs"
          />
          <button
            type="submit"
            disabled={uploading}
            className="rounded-md bg-scu-red px-4 py-2 text-sm font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {uploading ? "Analyzing…" : "Upload & detect"}
          </button>
        </form>
      </section>

      <section aria-labelledby="batches-heading">
        <h2 id="batches-heading" className="text-lg font-semibold">
          Past imports
        </h2>
        {batches.length === 0 ? (
          <p className="mt-3 rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600">
            No imports yet. Upload a statement above to get started.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {batches.map((batch) => (
              <li
                key={batch.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm"
              >
                <div>
                  <p className="text-sm font-medium">{batch.filename}</p>
                  <p className="text-xs text-gray-600">
                    {batch.rowCount} charge(s) ·{" "}
                    {batch.status === "CONFIRMED" ? "imported" : "undone"} ·{" "}
                    {formatDate(batch.createdAt)}
                  </p>
                </div>
                {batch.status === "CONFIRMED" && (
                  <button
                    type="button"
                    onClick={() => onUndo(batch.id)}
                    className="rounded-md border border-scu-red bg-white px-3 py-1.5 text-xs font-medium text-scu-red hover:bg-scu-red-light focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                  >
                    Undo import
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
