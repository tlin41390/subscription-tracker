import { z } from "zod";

export const BILLING_CYCLES = [
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "SEMIANNUAL",
  "YEARLY",
] as const;

export const SUBSCRIPTION_CATEGORIES = [
  "STREAMING",
  "MUSIC",
  "GAMING",
  "FITNESS",
  "FOOD",
  "LEARNING",
  "OTHER",
] as const;

export const SUBSCRIPTION_STATUSES = ["ACTIVE", "PAUSED", "CANCELLED"] as const;

export const createSubscriptionSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80, "Name is too long"),
  price: z
    .number("Price must be a number")
    .nonnegative("Price cannot be negative")
    .max(1_000_000, "Price is unreasonably large"),
  currency: z.string().trim().length(3, "Currency must be a 3-letter code").default("USD"),
  billingCycle: z.enum(BILLING_CYCLES, "Unsupported billing cycle").default("MONTHLY"),
  category: z.enum(SUBSCRIPTION_CATEGORIES, "Unsupported category").default("OTHER"),
  nextRenewalAt: z.coerce.date("nextRenewalAt must be a valid date"),
  startedAt: z.coerce.date("startedAt must be a valid date").optional(),
});

export const updateSubscriptionSchema = createSubscriptionSchema.partial().extend({
  status: z.enum(SUBSCRIPTION_STATUSES, "Unsupported status").optional(),
});

export const listQuerySchema = z.object({
  status: z.enum(SUBSCRIPTION_STATUSES).optional(),
  sort: z.enum(["monthlyCost", "name", "nextRenewalAt"]).default("monthlyCost"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateSubscriptionInput = z.output<typeof createSubscriptionSchema>;
export type UpdateSubscriptionInput = z.output<typeof updateSubscriptionSchema>;
export type ListQuery = z.output<typeof listQuerySchema>;
