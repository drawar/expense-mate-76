import { findRecurringHabits } from "../src/utils/insights/recurringHabits";
import type { TransactionOptimization } from "../src/utils/insights/pointsOptimization";

const NOW = new Date("2026-07-01T12:00:00");

const out = (cardId: string, net: number) => ({
  cardId,
  cardName: cardId.toUpperCase(),
  points: net,
  value: net,
  fee: 0,
  net,
});

const row = (
  merchant: string,
  date: string,
  used: string,
  nets: Record<string, number>
): TransactionOptimization => {
  const outcomes = Object.entries(nets).map(([id, n]) => out(id, n));
  const actual = outcomes.find((o) => o.cardId === used)!;
  const best = [...outcomes].sort((a, b) => b.net - a.net)[0];
  return {
    transaction: {
      id: merchant + date,
      date,
      amount: 40,
      currency: "CAD",
      paymentAmount: 40,
      paymentCurrency: "CAD",
      merchant: { name: merchant },
    } as never,
    category: "Dining Out",
    actual,
    best,
    missed: Math.max(0, best.net - actual.net),
    outcomes,
  };
};

const monthly = (
  merchant: string,
  used: string,
  nets: Record<string, number>
) =>
  ["2026-03-05", "2026-04-04", "2026-05-05", "2026-06-04"].map((d) =>
    row(merchant, `${d}T12:00:00`, used, nets)
  );

describe("findRecurringHabits", () => {
  it("finds a monthly habit, predicts the next date and picks the best card", () => {
    const h = findRecurringHabits(monthly("Gym", "a", { a: 40, b: 120 }), NOW);
    expect(h).toHaveLength(1);
    expect(h[0].bestCardId).toBe("b");
    expect(h[0].currentCardId).toBe("a");
    expect(h[0].alreadyBest).toBe(false);
    expect(h[0].monthlyGain).toBeGreaterThan(0);
    expect(h[0].nextExpected.getMonth()).toBe(6);
  });

  it("flags merchants already on their best card", () => {
    const h = findRecurringHabits(monthly("Gym", "b", { a: 40, b: 120 }), NOW);
    expect(h[0].alreadyBest).toBe(true);
    expect(h[0].monthlyGain).toBe(0);
  });

  it("ignores one-offs and merchants with too few purchases", () => {
    const rows = [row("Once", "2026-06-04T12:00:00", "a", { a: 1, b: 9 })];
    expect(findRecurringHabits(rows, NOW)).toEqual([]);
  });

  it("drops lapsed habits", () => {
    const old = ["2025-01-05", "2025-02-04", "2025-03-05"].map((d) =>
      row("Old Gym", `${d}T12:00:00`, "a", { a: 40, b: 120 })
    );
    expect(findRecurringHabits(old, NOW)).toEqual([]);
  });

  it("excludes Cathay Pacific churn and card payments", () => {
    const rows = [
      ...monthly("Cathay Pacific", "a", { a: 1, b: 100 }),
      ...monthly("American Express", "a", { a: 1, b: 100 }),
    ];
    expect(findRecurringHabits(rows, NOW)).toEqual([]);
  });
});
