import Link from "next/link";
import { ToastProvider } from "@/components/ui/ToastProvider";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <div className="min-h-screen bg-gray-50">
        <header className="border-b border-gray-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
            <p className="text-lg font-bold tracking-tight">SubTracker</p>
            <nav aria-label="Main navigation">
              <ul className="flex gap-6 text-sm font-medium">
                <li>
                  <Link
                    href="/dashboard"
                    className="text-gray-700 hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    Dashboard
                  </Link>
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
