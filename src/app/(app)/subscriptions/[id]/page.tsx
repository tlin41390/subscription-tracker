import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUserId } from "@/lib/auth";
import { getSubscription } from "@/services/subscriptions.service";
import { listCharges } from "@/services/charges.service";
import { AppError } from "@/lib/errors";
import { formatMoney, formatDate, CYCLE_LABELS } from "@/lib/format";
import { StatusBadge } from "@/components/ui/Badges";
import { AcknowledgeButton } from "@/components/dashboard/AcknowledgeButton";
import { PriceTimelineChart } from "@/components/charts/PriceTimelineChart";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function SubscriptionDetailPage({ params }: Props) {
  const { id } = await params;
  const userId = await requireUserId();

  const sub = await getSubscription(userId, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) notFound();
    throw err;
  });

  const charges = await listCharges(userId, id);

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
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{sub.name}</h1>
          <StatusBadge status={sub.status} />
        </div>
        <dl className="mt-4 grid gap-4 sm:grid-cols-4">
          <Summary label="Price" value={`${formatMoney(sub.price)} / ${CYCLE_LABELS[sub.billingCycle]}`} />
          <Summary label="Monthly cost" value={formatMoney(sub.monthlyCost)} />
          <Summary label="Next renewal" value={formatDate(sub.nextRenewalAt)} />
          <Summary
            label="Started"
            value={sub.startedAt ? formatDate(sub.startedAt) : "—"}
          />
        </dl>
      </header>

      <section aria-labelledby="price-timeline-heading">
        <h2 id="price-timeline-heading" className="text-lg font-semibold">
          Price over time
        </h2>
        <div className="mt-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <PriceTimelineChart
            data={[...charges].reverse().map((c) => ({
              date: c.chargedAt.toISOString(),
              amount: c.amount,
            }))}
          />
        </div>
      </section>

      <section aria-labelledby="price-changes-heading">
        <h2 id="price-changes-heading" className="text-lg font-semibold">
          Price changes
        </h2>
        {sub.priceChanges.length === 0 ? (
          <p className="mt-3 rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600">
            No price changes recorded for this subscription.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {sub.priceChanges.map((pc) => (
              <li
                key={pc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm"
              >
                <div>
                  <p className="text-sm">
                    {pc.oldPrice === null ? (
                      <span>Initial price {formatMoney(pc.newPrice)}</span>
                    ) : (
                      <span>
                        {formatMoney(pc.oldPrice)} →{" "}
                        <strong className={pc.newPrice > pc.oldPrice ? "text-red-700" : "text-green-700"}>
                          {formatMoney(pc.newPrice)}
                        </strong>
                      </span>
                    )}
                    <span className="ml-2 rounded-full border border-gray-300 bg-gray-50 px-2 py-0.5 text-xs text-gray-600">
                      {pc.source.toLowerCase()}
                    </span>
                  </p>
                  <p className="text-xs text-gray-600">
                    effective {formatDate(pc.effectiveDate)}
                    {pc.acknowledgedAt && ` · acknowledged ${formatDate(pc.acknowledgedAt)}`}
                  </p>
                </div>
                {!pc.acknowledgedAt && pc.oldPrice !== null && (
                  <AcknowledgeButton priceChangeId={pc.id} />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="charges-heading">
        <h2 id="charges-heading" className="text-lg font-semibold">
          Charge history
        </h2>
        {charges.length === 0 ? (
          <p className="mt-3 rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600">
            No charges recorded yet.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Charges for {sub.name}</caption>
              <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                <tr>
                  <th scope="col" className="px-4 py-3">Date</th>
                  <th scope="col" className="px-4 py-3 text-right">Amount</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {charges.map((charge) => (
                  <tr key={charge.id} className="border-b border-gray-100 last:border-0">
                    <td className="px-4 py-3">{formatDate(charge.chargedAt)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatMoney(charge.amount)}
                    </td>
                    <td className="px-4 py-3">{charge.status.toLowerCase()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-600">{label}</dt>
      <dd className="mt-1 text-lg font-semibold">{value}</dd>
    </div>
  );
}
