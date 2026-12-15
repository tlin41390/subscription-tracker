import { z } from "zod";
import { BILLING_CYCLES } from "@/lib/validation/subscription";

const importRowSchema = z.object({
  date: z.coerce.date("Row date must be a valid date"),
  amount: z
    .number("Row amount must be a number")
    .nonnegative("Row amount cannot be negative")
    .max(1_000_000, "Row amount is unreasonably large"),
});

export const confirmImportSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  contentHash: z.string().length(64),
  suggestions: z
    .array(
      z.object({
        merchant: z.string().trim().min(1).max(80),
        name: z.string().trim().min(1, "Name is required").max(80),
        billingCycle: z.enum(BILLING_CYCLES, "Unsupported billing cycle"),
        price: z
          .number("Price must be a number")
          .nonnegative("Price cannot be negative")
          .max(1_000_000, "Price is unreasonably large")
          .optional(),
        rows: z.array(importRowSchema).min(1, "At least one charge is required").max(500),
      }),
    )
    .min(1, "Accept at least one suggestion")
    .max(25),
});

export type ConfirmImportInput = z.output<typeof confirmImportSchema>;

/**
 * Rows the user fixed (or kept) after a file had per-row parse issues.
 * Re-validated strictly: a fix that is still broken returns 400 with
 * per-row details.
 */
export const reparseSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  contentHash: z.string().length(64),
  rows: z
    .array(
      z.object({
        date: z.coerce.date("Row date must be a valid date"),
        description: z.string().trim().min(1, "Row description is required").max(200),
        amount: z
          .number("Row amount must be a number")
          .nonnegative("Row amount cannot be negative")
          .max(1_000_000, "Row amount is unreasonably large"),
      }),
    )
    .min(1, "Keep at least one row")
    .max(2000),
});

export type ReparseInput = z.output<typeof reparseSchema>;
