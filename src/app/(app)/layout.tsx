import Link from "next/link";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { signOutAction } from "./actions";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <div className="min-h-screen bg-gray-50">
        <header className="border-b-2 border-scu-red bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
            <p className="text-lg font-bold tracking-tight text-scu-red">SubTracker</p>
            <nav aria-label="Main navigation">
              <ul className="flex items-center gap-6 text-sm font-medium">
                <li>
                  <Link
                    href="/dashboard"
                    className="text-gray-700 hover:text-scu-red focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                  >
                    Dashboard
                  </Link>
                </li>
                <li>
                  <Link
                    href="/import"
                    className="text-gray-700 hover:text-scu-red focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                  >
                    Import
                  </Link>
                </li>
                <li>
                  <Link
                    href="/budgets"
                    className="text-gray-700 hover:text-scu-red focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                  >
                    Budgets
                  </Link>
                </li>
                <li>
                  <Link
                    href="/chat"
                    className="text-gray-700 hover:text-scu-red focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                  >
                    Chat
                  </Link>
                </li>
                <li>
                  <form action={signOutAction}>
                    <button
                      type="submit"
                      className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
                    >
                      Sign out
                    </button>
                  </form>
                </li>
              </ul>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
      </div>
    </ToastProvider>
  );
}
