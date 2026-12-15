import Link from "next/link";
import { requireUserId } from "@/lib/auth";
import { ChatClient } from "@/components/chat/ChatClient";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  await requireUserId();

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb">
        <Link
          href="/dashboard"
          className="text-sm text-scu-red underline hover:text-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
        >
          ← Back to dashboard
        </Link>
      </nav>
      <header>
        <h1 className="text-2xl font-bold">Ask about your subscriptions</h1>
        <p className="mt-1 text-sm text-gray-600">
          Read-only Q&amp;A over your own data — the assistant cannot change
          anything and answers only subscription questions.
        </p>
      </header>
      <ChatClient />
    </div>
  );
}
