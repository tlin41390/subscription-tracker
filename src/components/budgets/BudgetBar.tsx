import { formatMoney } from "@/lib/format";
import { CATEGORY_LABELS } from "@/lib/labels";
import type { SubscriptionCategory } from "@prisma/client";

export function budgetLabel(category: SubscriptionCategory | null): string {
  return category === null ? "Overall" : (CATEGORY_LABELS[category] ?? category);
}

/** Progress bar for one budget: green under 75%, amber to 100%, red over. */
export function BudgetBar({
  category,
  monthlyLimit,
  monthlySpend,
  percent,
  over,
}: {
  category: SubscriptionCategory | null;
  monthlyLimit: number;
  monthlySpend: number;
  percent: number;
  over: boolean;
}) {
  const width = Math.min(percent, 100);
  const color = over ? "bg-red-600" : percent >= 75 ? "bg-amber-500" : "bg-emerald-600";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          {budgetLabel(category)}
          {over && (
            <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
              over budget
            </span>
          )}
        </p>
        <p className="text-xs text-gray-600">
          {formatMoney(monthlySpend)} / {formatMoney(monthlyLimit)} ({percent}%)
        </p>
      </div>
      <div
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${budgetLabel(category)} budget: ${formatMoney(monthlySpend)} of ${formatMoney(monthlyLimit)} per month`}
        className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-200"
      >
        <div className={`h-full rounded-full ${color}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}
