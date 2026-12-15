import { z } from "zod";
import { BILLING_CYCLES, SUBSCRIPTION_CATEGORIES } from "@/lib/validation/subscription";

export const setBudgetSchema = z.object({
  // null = the overall budget across all categories
  category: z.enum(SUBSCRIPTION_CATEGORIES, "Unsupported category").nullable(),
  monthlyLimit: z
    .number("Monthly limit must be a number")
    .nonnegative("Limit cannot be negative")
    .max(1_000_000, "Limit is unreasonably large"),
});

export type SetBudgetInput = z.output<typeof setBudgetSchema>;

/**
 * "Would saving this price change blow a budget?" — evaluated against the
 * user's current active subscriptions. With subscriptionId the proposal
 * replaces an existing subscription's price (edit / renewal confirmation);
 * otherwise it is a brand-new subscription.
 */
export const budgetPreviewSchema = z.object({
  category: z.enum(SUBSCRIPTION_CATEGORIES, "Unsupported category").optional(),
  price: z
    .number("Price must be a number")
    .nonnegative("Price cannot be negative")
    .max(1_000_000, "Price is unreasonably large"),
  billingCycle: z.enum(BILLING_CYCLES, "Unsupported billing cycle"),
  subscriptionId: z.string().min(1).max(40).optional(),
});

export type BudgetPreviewInput = z.output<typeof budgetPreviewSchema>;
