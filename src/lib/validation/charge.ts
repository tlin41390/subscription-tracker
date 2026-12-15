import { z } from "zod";

export const CHARGE_STATUSES = ["PENDING", "PAID", "FAILED", "REFUNDED"] as const;

export const createChargeSchema = z.object({
  amount: z
    .number("Amount must be a number")
    .nonnegative("Amount cannot be negative")
    .max(1_000_000, "Amount is unreasonably large"),
  chargedAt: z.coerce.date("chargedAt must be a valid date"),
  status: z.enum(CHARGE_STATUSES).default("PAID"),
  currency: z.string().trim().length(3, "Currency must be a 3-letter code").optional(),
});

export type CreateChargeInput = z.output<typeof createChargeSchema>;
