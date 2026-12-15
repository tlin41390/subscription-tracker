export default function DetailLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-8">
      <span className="sr-only">Loading subscription…</span>
      <div className="h-5 w-32 animate-pulse rounded bg-gray-200" />
      <div className="h-10 w-64 animate-pulse rounded bg-gray-200" />
      <div className="grid gap-4 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-lg bg-gray-200" />
        ))}
      </div>
      <div className="h-48 animate-pulse rounded-lg bg-gray-200" />
    </div>
  );
}
