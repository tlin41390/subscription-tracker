import Link from "next/link";
import { requireUserId } from "@/lib/auth";
import { getDashboard } from "@/services/dashboard.service";
import { formatMoney, formatDate, CYCLE_LABELS } from "@/lib/format";
import { StatusBadge, AlertBadge } from "@/components/ui/Badges";
import { AcknowledgeButton } from "@/components/dashboard/AcknowledgeButton";
import { RenewalPromptCard } from "@/components/dashboard/RenewalPromptCard";
import { SpendOverTimeChart } from "@/components/charts/SpendOverTimeChart";
import { AddSubscriptionForm } from "@/components/subscriptions/AddSubscriptionForm";
import { BudgetBar } from "@/components/budgets/BudgetBar";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const userId = await requireUserId();
  const data = await getDashboard(userId);

  if (data.subscriptionCount === 0) {
    return (
      <section aria-labelledby="empty-heading" className="mx-auto max-w-xl text-center">
        <h1 id="empty-heading" className="text-2xl font-bold">
          No subscriptions yet
        </h1>
        <p className="mt-2 text-gray-600">
          Add your first subscription to see your monthly spend and get alerted
          when prices go up.
        </p>
        <div className="mt-8 text-left">
          <AddSubscriptionForm openByDefault />
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <AddSubscriptionForm />
      </div>

      <section aria-labelledby="summary-heading">
        <h2 id="summary-heading" className="sr-only">
          Spending summary
        </h2>
        <dl className="grid gap-4 sm:grid-cols-3">
          <SummaryCard
            label="Total monthly spend"
            value={formatMoney(data.totalMonthly)}
            hint={`${data.activeCount} active subscription${data.activeCount === 1 ? "" : "s"}`}
          />
          <SummaryCard
            label="Most expensive"
            value={data.biggest ? data.biggest.name : "—"}
            hint={
              data.biggest
                ? `${formatMoney(data.biggest.monthlyCost)}/month`
                : "no active subscriptions"
            }
          />
          <SummaryCard
            label="Unacknowledged price alerts"
            value={String(data.unacknowledgedCount)}
            hint={
              data.unacknowledgedCount > 0
                ? "review the increases below"
                : "all caught up"
            }
          />
        </dl>
      </section>

      <section aria-labelledby="spend-heading">
        <h2 id="spend-heading" className="text-lg font-semibold">
          Monthly spend (last 12 months)
        </h2>
        <div className="mt-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <SpendOverTimeChart data={data.spendByMonth} />
        </div>
      </section>

      <section aria-labelledby="budgets-heading">
        <div className="flex items-center justify-between">
          <h2 id="budgets-heading" className="text-lg font-semibold">
            Budgets
          </h2>
          <Link
            href="/budgets"
            className="text-sm text-scu-red underline hover:text-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
          >
            Manage budgets
          </Link>
        </div>
        {data.budgets.length === 0 ? (
          <p className="mt-3 rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600">
            No budgets yet — set a monthly cap to keep spend in check.
          </p>
        ) : (
          <ul className="mt-3 space-y-4 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            {data.budgets.map((b) => (
              <li key={b.id}>
                <BudgetBar
                  category={b.category}
                  monthlyLimit={b.monthlyLimit}
                  monthlySpend={b.monthlySpend}
                  percent={b.percent}
                  over={b.over}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <RenewalPromptCard renewals={data.pendingRenewals} />

      {data.alerts.length > 0 && (
        <section
          aria-labelledby="alerts-heading"
          className="rounded-lg border border-red-200 bg-red-50 p-6"
        >
          <h2 id="alerts-heading" className="text-lg font-semibold text-red-900">
            Price increases to review
          </h2>
          <ul className="mt-4 space-y-3">
            {data.alerts.map((alert) => (
              <li
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-white px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    <Link
                      href={`/subscriptions/${alert.subscriptionId}`}
                      className="text-scu-red underline hover:text-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                    >
                      {alert.subscriptionName}
                    </Link>{" "}
                    went up{" "}
                    {alert.oldPrice === null ? (
                      ""
                    ) : (
                      <span>
                        {formatMoney(alert.oldPrice)} →{" "}
                        <strong>{formatMoney(alert.newPrice)}</strong>
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-gray-600">
                    +{formatMoney(alert.monthlyDelta)}/month · effective{" "}
                    {formatDate(alert.effectiveDate)}
                  </p>
                </div>
                <AcknowledgeButton priceChangeId={alert.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="subs-heading">
        <h2 id="subs-heading" className="text-lg font-semibold">
          Your subscriptions
        </h2>
        <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Subscriptions with monthly-normalized cost and price alerts
            </caption>
            <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
              <tr>
                <th scope="col" className="px-4 py-3">Name</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3 text-right">Price</th>
                <th scope="col" className="px-4 py-3 text-right">Monthly cost</th>
                <th scope="col" className="px-4 py-3 text-right">Next renewal</th>
                <th scope="col" className="px-4 py-3 text-center">Alerts</th>
              </tr>
            </thead>
            <tbody>
              {data.subscriptions.map((sub) => (
                <tr key={sub.id} className="border-b border-gray-100 last:border-0">
                  <td className="px-4 py-3 font-medium">
                    <Link
                      href={`/subscriptions/${sub.id}`}
                      className="text-scu-red underline hover:text-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                    >
                      {sub.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={sub.status} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatMoney(sub.price)}
                    <span className="text-xs text-gray-500">
                      {" "}
                      / {CYCLE_LABELS[sub.billingCycle]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatMoney(sub.monthlyCost)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {formatDate(sub.nextRenewalAt)}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <AlertBadge count={sub.unacknowledgedAlerts} />
                    {sub.unacknowledgedAlerts === 0 && (
                      <span className="text-xs text-gray-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <dt className="text-sm font-medium text-gray-600">{label}</dt>
      <dd className="mt-1 text-2xl font-bold tracking-tight">{value}</dd>
      <p className="mt-1 text-xs text-gray-500">{hint}</p>
    </div>
  );
}
