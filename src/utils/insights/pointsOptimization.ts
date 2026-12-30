/**
 * Points optimization: for each past transaction, compare what the card that
 * was actually used earned with what every other card would have earned, in a
 * single target miles currency.
 *
 * Pure logic with injected collaborators (`calcPoints`, conversion rates) so
 * it is unit-testable; the app wires them to RewardService/ConversionService
 * in `useInsightsPage`/`usePointsOptimization`.
 *
 * Both the actual card and the alternatives are re-simulated with the same
 * engine so the comparison is apples-to-apples (stored points may include
 * manual edits or offers). Monthly caps are NOT applied, so savings are an
 * upper bound.
 */
import type { PaymentMethod, Transaction } from "@/types";

export interface OptimizationCard {
  id: string;
  name: string;
  /** Reward currency of the card (resolved from rewardCurrencyId/issuer). */
  rewardCurrencyId: string | null;
  paymentMethod: PaymentMethod;
}

export interface CardOutcome {
  cardId: string;
  cardName: string;
  points: number;
  /** Points converted to the target miles currency (gross). */
  value: number;
  /** Foreign-transaction fee on this card, expressed in target miles. */
  fee: number;
  /** value - fee: what the comparison ranks on. */
  net: number;
}

export interface TransactionOptimization {
  transaction: Transaction;
  category: string;
  actual: CardOutcome;
  best: CardOutcome;
  /** best.net - actual.net, in target miles. 0 when actual is already best. */
  missed: number;
  /** All outcomes, best first. */
  outcomes: CardOutcome[];
}

export interface SwitchSuggestion {
  fromCardId: string;
  fromCardName: string;
  toCardId: string;
  toCardName: string;
  count: number;
  missed: number;
  examples: string[];
}

export interface OptimizationSummary {
  analyzed: number;
  skipped: number;
  totalActual: number;
  totalBest: number;
  totalMissed: number;
  /** Share of the achievable total that was actually earned (0-1). */
  efficiency: number;
  switches: SwitchSuggestion[];
  byCategory: Array<{ category: string; missed: number; count: number }>;
  topMisses: TransactionOptimization[];
}

export interface OptimizeInput {
  transactions: Transaction[];
  cards: OptimizationCard[];
  /** Points a card would earn on the transaction (0 if no matching rule). */
  calcPoints: (card: OptimizationCard, tx: Transaction) => Promise<number>;
  /** Conversion rate reward currency -> target miles currency (1 for same). */
  rates: Record<string, number | null>;
  getCategory: (tx: Transaction) => string;
  /**
   * FX fee for using `card` on `tx`, expressed in target miles (0 when the
   * purchase is not in a foreign currency for that card).
   */
  feeMiles?: (card: OptimizationCard, tx: Transaction) => number;
  /** Ignore misses smaller than this many target miles. */
  minMissed?: number;
  onProgress?: (done: number, total: number) => void;
  concurrency?: number;
}

const isCreditCard = (tx: Transaction) =>
  tx.paymentMethod?.type === "credit_card" ||
  (tx.paymentMethod?.type as string) === "credit";

export async function optimizePoints({
  transactions,
  cards,
  calcPoints,
  rates,
  getCategory,
  feeMiles,
  minMissed = 5,
  onProgress,
  concurrency = 12,
}: OptimizeInput): Promise<{
  rows: TransactionOptimization[];
  summary: OptimizationSummary;
}> {
  const eligible = transactions.filter(
    (tx) => !tx.is_deleted && tx.amount > 0 && isCreditCard(tx)
  );
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const rows: TransactionOptimization[] = [];
  let skipped = 0;
  let done = 0;

  const valueOf = (card: OptimizationCard, points: number): number | null => {
    if (!card.rewardCurrencyId) return null;
    const rate = rates[card.rewardCurrencyId];
    return rate == null ? null : points * rate;
  };

  const work = async (tx: Transaction) => {
    const actualCard =
      cardById.get(tx.paymentMethod.id) ??
      ({
        id: tx.paymentMethod.id,
        name: tx.paymentMethod.name,
        rewardCurrencyId: tx.paymentMethod.rewardCurrencyId ?? null,
        paymentMethod: tx.paymentMethod,
      } as OptimizationCard);

    const outcomes: CardOutcome[] = [];
    for (const card of [
      actualCard,
      ...cards.filter((c) => c.id !== actualCard.id),
    ]) {
      try {
        const points = await calcPoints(card, tx);
        const value = valueOf(card, points);
        if (value == null) continue;
        const fee = feeMiles?.(card, tx) ?? 0;
        outcomes.push({
          cardId: card.id,
          cardName: card.name,
          points,
          value,
          fee,
          net: value - fee,
        });
      } catch {
        // No rule / calculation failure for this card: not comparable.
      }
    }

    const actual = outcomes.find((o) => o.cardId === actualCard.id);
    if (!actual || outcomes.length < 2) {
      skipped++;
      return;
    }
    outcomes.sort((a, b) => b.net - a.net);
    const best = outcomes[0];
    rows.push({
      transaction: tx,
      category: getCategory(tx),
      actual,
      best: best.net > actual.net ? best : actual,
      missed: Math.max(0, best.net - actual.net),
      outcomes,
    });
  };

  // Simple bounded-concurrency pool.
  let cursor = 0;
  const runners = Array.from(
    { length: Math.min(concurrency, eligible.length) },
    async () => {
      while (cursor < eligible.length) {
        const tx = eligible[cursor++];
        await work(tx);
        onProgress?.(++done, eligible.length);
      }
    }
  );
  await Promise.all(runners);

  return { rows, summary: summarize(rows, skipped, minMissed) };
}

export function summarize(
  rows: TransactionOptimization[],
  skipped: number,
  minMissed = 5
): OptimizationSummary {
  const material = rows.filter((r) => r.missed >= minMissed);
  const totalActual = rows.reduce((s, r) => s + r.actual.net, 0);
  const totalMissed = material.reduce((s, r) => s + r.missed, 0);
  const totalBest = totalActual + totalMissed;

  const switchMap = new Map<string, SwitchSuggestion>();
  const catMap = new Map<string, { missed: number; count: number }>();
  for (const r of material) {
    const key = `${r.actual.cardId}>${r.best.cardId}`;
    const s = switchMap.get(key) ?? {
      fromCardId: r.actual.cardId,
      fromCardName: r.actual.cardName,
      toCardId: r.best.cardId,
      toCardName: r.best.cardName,
      count: 0,
      missed: 0,
      examples: [],
    };
    s.count += 1;
    s.missed += r.missed;
    const merchant = r.transaction.merchant?.name;
    if (merchant && s.examples.length < 3 && !s.examples.includes(merchant))
      s.examples.push(merchant);
    switchMap.set(key, s);

    const c = catMap.get(r.category) ?? { missed: 0, count: 0 };
    c.missed += r.missed;
    c.count += 1;
    catMap.set(r.category, c);
  }

  return {
    analyzed: rows.length,
    skipped,
    totalActual,
    totalBest,
    totalMissed,
    efficiency: totalBest > 0 ? totalActual / totalBest : 1,
    switches: [...switchMap.values()].sort((a, b) => b.missed - a.missed),
    byCategory: [...catMap.entries()]
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.missed - a.missed),
    topMisses: [...material].sort((a, b) => b.missed - a.missed).slice(0, 15),
  };
}
