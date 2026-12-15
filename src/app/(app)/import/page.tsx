import Link from "next/link";
import { requireUserId } from "@/lib/auth";
import { listBatches } from "@/services/import.service";
import { ImportClient } from "@/components/import/ImportClient";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const userId = await requireUserId();
  const batches = await listBatches(userId);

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
        <h1 className="text-2xl font-bold">Import from bank statement</h1>
        <p className="mt-1 text-sm text-gray-600">
          Find your subscriptions automatically, review, then import.
        </p>
      </header>
      <ImportClient
        initialBatches={batches.map((b) => ({
          id: b.id,
          filename: b.filename,
          rowCount: b.rowCount,
          status: b.status,
          createdAt: b.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
