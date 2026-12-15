export interface PriorCharge {
  amount: number;
}

export interface PriceChangeDetection {
  oldPrice: number;
  newPrice: number;
}

/**
 * Compares a new charge against the most recent prior charge.
 * Returns the detected increase, or null for: first charge,
 * unchanged price, or a decrease.
 */
export function detectPriceChange(
  priorCharge: PriorCharge | null | undefined,
  newAmount: number,
): PriceChangeDetection | null {
  if (!priorCharge) return null;
  if (newAmount > priorCharge.amount) {
    return { oldPrice: priorCharge.amount, newPrice: newAmount };
  }
  return null;
}
