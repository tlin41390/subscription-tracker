import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";

// Placeholder until Auth.js is wired: resolves the seeded demo user.
// Swap the implementation for a real session lookup — the handler and
// services stay untouched.
const DEMO_EMAIL = "demo@student.edu";

export async function getCurrentUserId(): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { email: DEMO_EMAIL },
    select: { id: true },
  });
  if (!user) throw new AppError(401, "UNAUTHENTICATED", "No active session");
  return user.id;
}
