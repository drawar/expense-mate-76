/**
 * Recurring-spend habits: merchants you've bought from repeatedly, how often
 * and when you're likely to buy next, and the single best card to use for
 * them going forward.
 *
 * Works on the per-transaction optimization rows (each already has the net
 * miles value for every card), so no extra reward calculations are needed.
 */
import { isCuttableMerchant } from "./cutCandidates";
import type { TransactionOptimization } from "./pointsOptimization";

/** Booking-and-cancellation churn (per the user): never a real habit. */
export const HABIT_EXCLUDED_MERCHANTS = /cathay pacific/i;

export const HABIT_THRESHOLDS = {
  minPurchases: 3,
  minDistinctMonths: 2,
  /** Median gap between purchases must be at most this to count as a habit. */
  maxMedianIntervalDays: 95,
  /** Still active if the last purchase was within this many median intervals. */
  activeIntervals: 2.5,
  activeMaxDays: 75,
  /** Ignore gains below this many miles per month. */
  minMonthlyGain: 5,
} as const;

export interface RecurringHabit {
  merchant: string;
  category: string;
  count: number;
  /** Purchases per month, over the time since the first purchase. */
  perMonth: number;
  medianIntervalDays: number;
  avgAmount: number;
  amountCurrency: string;
  lastPurchase: Date;
  nextExpected: Date;
  currentCardId: string;
  currentCardName: string;
  bestCardId: string;
  bestCardName: string;
  alreadyBest: boolean;
  /** Net miles per month on the cards actually used / on the best card. */
  currentMonthly: number;
  bestMonthly: number;
  monthlyGain: number;
  annualGain: number;
}

const DAY = 86_400_000;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function findRecurringHabits(
  rows: TransactionOptimization[],
  now: Date = new Date()
): RecurringHabit[] {
  const T = HABIT_THRESHOLDS;
  const byMerchant = new Map<string, TransactionOptimization[]>();
  for (const r of rows) {
    const name = r.transaction.merchant?.name?.trim();
    if (!name || HABIT_EXCLUDED_MERCHANTS.test(name)) continue;
    if (!isCuttableMerchant(name, r.category)) continue;
    const key = name.toLowerCase();
    byMerchant.set(key, [...(byMerchant.get(key) ?? []), r]);
  }

  const habits: RecurringHabit[] = [];
  for (const group of byMerchant.values()) {
    if (group.length < T.minPurchases) continue;
    const sorted = [...group].sort((a, b) =>
      a.transaction.date.localeCompare(b.transaction.date)
    );
    const dates = sorted.map((r) => new Date(r.transaction.date));
    const months = new Set(
      dates.map((d) => `${d.getFullYear()}-${d.getMonth()}`)
    );
    if (months.size < T.minDistinctMonths) continue;

    const gaps = dates
      .slice(1)
      .map((d, i) => (d.getTime() - dates[i].getTime()) / DAY)
      .filter((g) => g >= 0.5); // same-day splits aren't a cadence
    if (gaps.length === 0) continue;
    const interval = median(gaps);
    if (interval > T.maxMedianIntervalDays) continue;

    const last = dates[dates.length - 1];
    const sinceLast = (now.getTime() - last.getTime()) / DAY;
    if (sinceLast > Math.min(T.activeMaxDays, interval * T.activeIntervals))
      continue; // lapsed: probably not coming back

    // Months of history to spread totals over (>= 1).
    const spanMonths = Math.max(
      1,
      (now.getTime() - dates[0].getTime()) / (DAY * 30.4)
    );

    // Total net miles per card across this merchant's purchases.
    const cardTotals = new Map<string, { name: string; net: number }>();
    for (const r of sorted) {
      for (const o of r.outcomes) {
        const cur = cardTotals.get(o.cardId) ?? { name: o.cardName, net: 0 };
        cur.net += o.net;
        cardTotals.set(o.cardId, cur);
      }
    }
    const [bestId, best] = [...cardTotals.entries()].sort(
      (a, b) => b[1].net - a[1].net
    )[0];

    const used = new Map<string, { name: string; n: number }>();
    for (const r of sorted) {
      const u = used.get(r.actual.cardId) ?? { name: r.actual.cardName, n: 0 };
      u.n += 1;
      used.set(r.actual.cardId, u);
    }
    const [currentId, current] = [...used.entries()].sort(
      (a, b) => b[1].n - a[1].n
    )[0];

    const actualTotal = sorted.reduce((s, r) => s + r.actual.net, 0);
    const currentMonthly = actualTotal / spanMonths;
    const bestMonthly = best.net / spanMonths;
    const monthlyGain = Math.max(0, bestMonthly - currentMonthly);
    const lastTx = sorted[sorted.length - 1].transaction;

    habits.push({
      merchant: sorted[0].transaction.merchant.name,
      category: sorted[0].category,
      count: sorted.length,
      perMonth: sorted.length / spanMonths,
      medianIntervalDays: interval,
      avgAmount:
        sorted.reduce(
          (s, r) => s + (r.transaction.paymentAmount ?? r.transaction.amount),
          0
        ) / sorted.length,
      amountCurrency: lastTx.paymentCurrency ?? lastTx.currency,
      lastPurchase: last,
      nextExpected: new Date(last.getTime() + interval * DAY),
      currentCardId: currentId,
      currentCardName: current.name,
      bestCardId: bestId,
      bestCardName: best.name,
      alreadyBest: bestId === currentId || monthlyGain < T.minMonthlyGain,
      currentMonthly,
      bestMonthly,
      monthlyGain,
      annualGain: monthlyGain * 12,
    });
  }

  return habits.sort((a, b) => b.monthlyGain - a.monthlyGain);
}
