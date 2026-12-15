import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { toMonthly } from "@/lib/billing";
import { getSubscription } from "@/services/subscriptions.service";
import { getDashboard } from "@/services/dashboard.service";

/**
 * The chatbot's ONLY access to data: four read-only tools, each executing
 * its Prisma queries with the signed-in user's id. No tool accepts a userId
 * argument, no tool can write, and no other database surface is exposed to
 * the model — the structural half of the safeguard (the prompt-level rules
 * live in src/lib/chat-prompt.ts).
 */

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export const CHAT_TOOLS: ToolSpec[] = [
  {
    name: "list_subscriptions",
    description:
      "List the signed-in user's subscriptions with name, category, price, billing cycle, status, normalized monthly cost, and next renewal date. Use this first to find a subscription's id for other tools.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_price_history",
    description:
      "Get one subscription's full price-change history (old price, new price, effective date, source) by subscription id. Use list_subscriptions first to find the id.",
    parameters: {
      type: "object",
      properties: {
        subscriptionId: { type: "string", description: "Subscription id from list_subscriptions" },
      },
      required: ["subscriptionId"],
      additionalProperties: false,
    },
  },
  {
    name: "get_monthly_summary",
    description:
      "Overall summary of the user's subscription spending: total normalized monthly cost, active count, spend per category, budget status (limit, spend, over?), biggest subscription, unacknowledged price alerts, and the last 12 months of actual charged spend.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_renewals",
    description:
      "Upcoming and overdue renewals for the user's active subscriptions within the next 90 days, plus renewals already due but not yet charged.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
];

export interface ToolCallRecord {
  name: string;
  args: string;
}

/** Argument validation per tool (defense against malformed model output). */
const getPriceHistoryArgs = z.object({
  subscriptionId: z.string().min(1).max(40),
});

/**
 * Executes one tool call for the signed-in user. Returns a JSON-serializable
 * result that becomes the tool message back to the model.
 */
export async function executeChatTool(
  userId: string,
  name: string,
  rawArgs: string,
): Promise<unknown> {
  switch (name) {
    case "list_subscriptions": {
      const subs = await prisma.subscription.findMany({
        where: { userId },
        select: {
          id: true,
          name: true,
          category: true,
          price: true,
          currency: true,
          billingCycle: true,
          status: true,
          nextRenewalAt: true,
        },
      });
      return subs.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        price: Number(s.price),
        currency: s.currency,
        billingCycle: s.billingCycle,
        status: s.status,
        monthlyCost: toMonthly(Number(s.price), s.billingCycle),
        nextRenewalAt: s.nextRenewalAt,
      }));
    }

    case "get_price_history": {
      const parse = getPriceHistoryArgs.safeParse(JSON.parse(rawArgs || "{}"));
      if (!parse.success) return { error: "Invalid subscriptionId" };
      const sub = await getSubscription(userId, parse.data.subscriptionId);
      return {
        id: sub.id,
        name: sub.name,
        currentPrice: sub.price,
        billingCycle: sub.billingCycle,
        monthlyCost: sub.monthlyCost,
        status: sub.status,
        priceChanges: sub.priceChanges.map((pc) => ({
          from: pc.oldPrice,
          to: pc.newPrice,
          effectiveDate: pc.effectiveDate,
          source: pc.source,
        })),
      };
    }

    case "get_monthly_summary": {
      const d = await getDashboard(userId);
      const byCategory: Record<string, number> = {};
      for (const s of d.subscriptions) {
        if (s.status === "CANCELLED") continue;
        byCategory[s.category] =
          Math.round(((byCategory[s.category] ?? 0) + s.monthlyCost) * 100) / 100;
      }
      return {
        totalMonthlyCost: d.totalMonthly,
        activeCount: d.activeCount,
        subscriptionCount: d.subscriptionCount,
        spendByCategory: byCategory,
        biggest: d.biggest,
        unacknowledgedPriceAlerts: d.unacknowledgedCount,
        recentPriceIncreases: d.alerts.map((a) => ({
          subscription: a.subscriptionName,
          from: a.oldPrice,
          to: a.newPrice,
          monthlyDelta: a.monthlyDelta,
          effectiveDate: a.effectiveDate,
        })),
        budgets: d.budgets.map((b) => ({
          scope: b.category ?? "overall",
          monthlyLimit: b.monthlyLimit,
          monthlySpend: b.monthlySpend,
          percent: b.percent,
          over: b.over,
        })),
        actualSpendByMonth: d.spendByMonth,
      };
    }

    case "get_renewals": {
      const d = await getDashboard(userId);
      const horizon = Date.now() + 90 * 86_400_000;
      const upcoming = d.subscriptions
        .filter(
          (s) =>
            s.status === "ACTIVE" &&
            s.nextRenewalAt.getTime() > Date.now() &&
            s.nextRenewalAt.getTime() <= horizon,
        )
        .map((s) => ({
          subscription: s.name,
          monthlyCost: s.monthlyCost,
          renewsAt: s.nextRenewalAt,
          overdue: false,
        }));
      const overdue = d.pendingRenewals.map((r) => ({
        subscription: r.name,
        monthlyCost: toMonthly(r.currentPrice, r.billingCycle),
        renewsAt: r.dueAt,
        overdue: true,
      }));
      return { overdue, upcoming };
    }

    default:
      // Unknown tool names can only come from a misbehaving model.
      throw new AppError(400, "VALIDATION_ERROR", `Unknown tool: ${name}`);
  }
}
