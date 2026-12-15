import type { Subscription } from "@prisma/client";

const STATUS_STYLES: Record<Subscription["status"], string> = {
  ACTIVE: "bg-green-100 text-green-800 border-green-300",
  PAUSED: "bg-yellow-100 text-yellow-800 border-yellow-300",
  CANCELLED: "bg-gray-100 text-gray-600 border-gray-300",
};

export function StatusBadge({ status }: { status: Subscription["status"] }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      {status.toLowerCase()}
      <span className="sr-only"> subscription</span>
    </span>
  );
}

export function AlertBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      className="inline-flex items-center rounded-full border border-red-300 bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800"
      aria-label={`${count} unacknowledged price increase${count > 1 ? "s" : ""}`}
    >
      <span aria-hidden="true">▲</span>
      {count}
    </span>
  );
}
