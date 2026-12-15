"use client";

export default function DetailError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section role="alert" className="mx-auto max-w-xl text-center">
      <h1 className="text-2xl font-bold text-red-900">Something went wrong</h1>
      <p className="mt-2 text-gray-600">
        This subscription could not be loaded. {error.message}
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 rounded-md bg-scu-red px-4 py-2 text-sm font-semibold text-white hover:bg-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red focus-visible:ring-offset-2"
      >
        Try again
      </button>
    </section>
  );
}
