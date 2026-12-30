/**
 * Month-by-month spending trend. Pure functions, no React.
 *
 * Amount per row = paymentAmount (statement amount) ?? amount, minus any
 * reimbursement, converted to the display currency. Refunds (negative rows)
 * net against their month; category/merchant totals are clamped at 0 so a
 * refund of last month's purchase never shows as negative spend.
 */
import type { Currency, Transaction } from "@/types";
import { CurrencyService } from "@/core/currency";
import { getEffectiveCategory } from "@/utils/categoryMapping";
import {
  getSpendingTier,
  type SpendingTier,
} from "@/utils/constants/categories";

export interface MonthlyBucket {
  /** "YYYY-MM" */
  month: string;
  total: number;
  txCount: number;
  byCategory: Record<string, number>;
  byTier: Record<SpendingTier, number>;
  byMerchant: Record<string, { amount: number; count: number }>;
  /** Category each merchant was last seen in this month. */
  merchantCategory: Record<string, string>;
}

export interface TrendOptions {
  currency: Currency;
  /** Drop transactions flagged excludeFromBudget (the user's one-offs). */
  excludeOneOffs: boolean;
  /** Include only the most recent N calendar months, ending at `now`. */
  months?: number;
  now?: Date;
}

export function monthKey(dateIso: string): string {
  const d = new Date(dateIso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Net amount of a transaction in the display currency. */
export function netAmount(tx: Transaction, currency: Currency): number {
  const raw = (tx.paymentAmount ?? tx.amount) - (tx.reimbursementAmount ?? 0);
  const from = (tx.paymentCurrency ?? tx.currency) as Currency;
  return CurrencyService.convert(raw, from, currency);
}

/** Last `n` month keys ending at `now`, oldest first. */
export function lastMonthKeys(n: number, now: Date = new Date()): string[] {
  const keys: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    );
  }
  return keys;
}

const emptyTiers = (): Record<SpendingTier, number> =>
  ({ Essentials: 0, Lifestyle: 0, Other: 0 }) as Record<SpendingTier, number>;

export function buildMonthlyTrend(
  transactions: Transaction[],
  options: TrendOptions
): MonthlyBucket[] {
  const { currency, excludeOneOffs, months = 12, now = new Date() } = options;
  const keys = lastMonthKeys(months, now);
  const buckets = new Map<string, MonthlyBucket>(
    keys.map((month) => [
      month,
      {
        month,
        total: 0,
        txCount: 0,
        byCategory: {},
        byTier: emptyTiers(),
        byMerchant: {},
        merchantCategory: {},
      },
    ])
  );

  for (const tx of transactions) {
    if (tx.is_deleted) continue;
    if (excludeOneOffs && tx.excludeFromBudget) continue;
    const bucket = buckets.get(monthKey(tx.date));
    if (!bucket) continue;

    const amount = netAmount(tx, currency);
    const category = getEffectiveCategory(tx);
    const merchant = tx.merchant?.name || "Unknown";

    bucket.total += amount;
    bucket.txCount += 1;
    bucket.byCategory[category] = (bucket.byCategory[category] ?? 0) + amount;
    bucket.byTier[getSpendingTier(category)] += amount;
    const m = bucket.byMerchant[merchant] ?? { amount: 0, count: 0 };
    m.amount += amount;
    if (amount > 0) m.count += 1;
    bucket.byMerchant[merchant] = m;
    bucket.merchantCategory[merchant] = category;
  }

  // Clamp: refunds can't make a category/merchant/tier negative.
  for (const b of buckets.values()) {
    for (const k of Object.keys(b.byCategory))
      b.byCategory[k] = Math.max(0, b.byCategory[k]);
    for (const k of Object.keys(b.byMerchant))
      b.byMerchant[k].amount = Math.max(0, b.byMerchant[k].amount);
    for (const k of Object.keys(b.byTier) as SpendingTier[])
      b.byTier[k] = Math.max(0, b.byTier[k]);
    b.total = Math.max(0, b.total);
  }

  return keys.map((k) => buckets.get(k)!);
}
