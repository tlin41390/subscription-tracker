import Link from "next/link";
import { requireUserId } from "@/lib/auth";
import { listBudgets } from "@/services/budgets.service";
import { BudgetsClient } from "@/components/budgets/BudgetsClient";

export const dynamic = "force-dynamic";

export default async function BudgetsPage() {
  const userId = await requireUserId();
  const budgets = await listBudgets(userId);

  return (
    <div className="space-y-8">
      <nav aria-label="Breadcrumb">
        <Link
          href="/dashboard"
          className="text-sm text-scu-red underline hover:text-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
        >
          ← Back to dashboard
        </Link>
      </nav>
      <header>
        <h1 className="text-2xl font-bold">Spending budgets</h1>
        <p className="mt-1 text-sm text-gray-600">
          Keep your subscriptions under a monthly cap — overall or per category.
        </p>
      </header>
      <BudgetsClient
        initialBudgets={budgets.map((b) => ({
          id: b.id,
          category: b.category,
          monthlyLimit: b.monthlyLimit,
          monthlySpend: b.monthlySpend,
          percent: b.percent,
          over: b.over,
        }))}
      />
    </div>
  );
}
