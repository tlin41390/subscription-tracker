import type { BillingCycle } from "@prisma/client";
import type { ParsedRow } from "@/services/import-csv";

const STOPWORDS = new Set([
  "com", "www", "net", "org", "inc", "llc", "ltd", "corp", "co", "pos",
  "purchase", "payment", "autopay", "auto", "pay", "debit", "credit",
  "card", "online", "svc", "service", "recurring", "subscription",
  "usa", "us", "san", "francisco", "ca", "usa",
]);

export interface MerchantSuggestion {
  merchant: string;
  amount: number;
  billingCycle: BillingCycle | null;
  charges: number;
  firstDate: Date;
  lastDate: Date;
  intervalDays: number;
  singleCharge: boolean;
  /** Chronological (date, amount) pairs, ready for review + import. */
  history: { date: Date; amount: number }[];
}

/** "NETFLIX.COM 866-579-7172" -> "netflix"; digits and boilerplate stripped. */
export function normalizeMerchant(description: string): string {
  const cleaned = description.toLowerCase().replace(/[^a-z ]+/g, " ");
  const tokens = cleaned.split(/\s+/).filter((t) => t !== "" && !STOPWORDS.has(t));
  return tokens.length > 0 ? tokens[0] : "unknown";
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function gapDays(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

function cycleForInterval(interval: number): BillingCycle | null {
  if (interval >= 5 && interval <= 9) return "WEEKLY";
  if (interval >= 22 && interval <= 38) return "MONTHLY";
  if (interval >= 320 && interval <= 410) return "YEARLY";
  return null;
}

function modalAmount(history: { date: Date; amount: number }[]): number {
  const counts = new Map<string, { count: number; last: number }>();
  for (const h of history) {
    const key = h.amount.toFixed(2);
    const entry = counts.get(key) ?? { count: 0, last: h.amount };
    entry.count++;
    entry.last = h.amount;
    counts.set(key, entry);
  }
  let best: { key: string; count: number; last: number } | null = null;
  for (const [key, { count, last }] of counts) {
    if (!best || count > best.count) best = { key, count, last };
  }
  return best ? best.last : history[history.length - 1].amount;
}

/**
 * Groups statement rows by normalized merchant and flags recurring ones:
 * similar amounts at a regular ~7, ~30 or ~365 day interval. A price change
 * mid-history (step in amounts) does NOT disqualify a merchant. Merchants
 * with a single charge are returned flagged (singleCharge) so the review
 * screen can offer them with a warning. Irregular merchants are omitted.
 */
export function detectRecurring(rows: ParsedRow[]): MerchantSuggestion[] {
  const groups = new Map<string, ParsedRow[]>();
  for (const row of rows) {
    const merchant = normalizeMerchant(row.description);
    const group = groups.get(merchant) ?? [];
    group.push(row);
    groups.set(merchant, group);
  }

  const suggestions: MerchantSuggestion[] = [];
  for (const [merchant, groupRows] of groups) {
    // exact duplicates (same day, same amount) collapse
    const seen = new Set<string>();
    const history = groupRows
      .map((r) => ({ date: r.date, amount: r.amount }))
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .filter((h) => {
        const key = `${h.date.getTime()}|${h.amount}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

    if (history.length === 0) continue;

    if (history.length === 1) {
      suggestions.push({
        merchant,
        amount: history[0].amount,
        billingCycle: null,
        charges: 1,
        firstDate: history[0].date,
        lastDate: history[0].date,
        intervalDays: 0,
        singleCharge: true,
        history,
      });
      continue;
    }

    const gaps = history.slice(1).map((h, i) => gapDays(history[i].date, h.date));
    const interval = median(gaps);
    const cycle = cycleForInterval(interval);
    if (!cycle) continue; // irregular cadence: not a subscription

    const amounts = history.map((h) => h.amount);
    if (Math.max(...amounts) / Math.min(...amounts) > 1.6) continue; // too wild to be one sub

    suggestions.push({
      merchant,
      amount: modalAmount(history),
      billingCycle: cycle,
      charges: history.length,
      firstDate: history[0].date,
      lastDate: history[history.length - 1].date,
      intervalDays: interval,
      singleCharge: false,
      history,
    });
  }

  return suggestions.sort(
    (a, b) => b.charges - a.charges || a.merchant.localeCompare(b.merchant),
  );
}
