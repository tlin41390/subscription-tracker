import { describe, it, expect } from "vitest";
import { detectPriceChange } from "../src/services/price-detection";

describe("detectPriceChange", () => {
  it("returns null for the first charge (no prior charge to compare)", () => {
    expect(detectPriceChange(null, 15.49)).toBeNull();
    expect(detectPriceChange(undefined, 15.49)).toBeNull();
  });

  it("detects an increase over the prior charge", () => {
    expect(detectPriceChange({ amount: 12.99 }, 15.49)).toEqual({
      oldPrice: 12.99,
      newPrice: 15.49,
    });
  });

  it("returns null when the price is unchanged", () => {
    expect(detectPriceChange({ amount: 15.49 }, 15.49)).toBeNull();
  });

  it("returns null on a price decrease", () => {
    expect(detectPriceChange({ amount: 15.49 }, 9.99)).toBeNull();
  });

  it("detects an increase from a zero-amount prior", () => {
    expect(detectPriceChange({ amount: 0 }, 4.99)).toEqual({
      oldPrice: 0,
      newPrice: 4.99,
    });
  });

  it("never fires on equal zero amounts", () => {
    expect(detectPriceChange({ amount: 0 }, 0)).toBeNull();
  });

  it("compares amounts only — dates are resolved by the caller's prior-charge query", () => {
    // A backdated charge reaches this function already paired with its
    // point-in-time predecessor; the function stays date-agnostic.
    expect(detectPriceChange({ amount: 5.99 }, 6.99)).toEqual({
      oldPrice: 5.99,
      newPrice: 6.99,
    });
  });
});
