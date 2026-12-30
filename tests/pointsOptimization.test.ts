import {
  optimizePoints,
  type OptimizationCard,
} from "../src/utils/insights/pointsOptimization";
import type { Transaction } from "../src/types";

const card = (id: string, cur: string | null = "cur"): OptimizationCard => ({
  id,
  name: id.toUpperCase(),
  rewardCurrencyId: cur,
  paymentMethod: { id, name: id.toUpperCase(), type: "credit_card" } as never,
});

const tx = (id: string, cardId: string, amount = 100, extra = {}) =>
  ({
    id,
    amount,
    date: "2026-05-01T12:00:00",
    merchant: { name: `M-${id}` },
    paymentMethod: {
      id: cardId,
      name: cardId.toUpperCase(),
      type: "credit_card",
    },
    ...extra,
  }) as unknown as Transaction;

const base = {
  rates: { cur: 1, cur2: 0.5 } as Record<string, number | null>,
  getCategory: () => "Dining Out",
};

describe("optimizePoints", () => {
  it("finds the best card and the missed miles", async () => {
    const pts: Record<string, number> = { a: 100, b: 300 };
    const { rows, summary } = await optimizePoints({
      ...base,
      transactions: [tx("1", "a")],
      cards: [card("a"), card("b")],
      calcPoints: async (c) => pts[c.id],
    });
    expect(rows[0].best.cardId).toBe("b");
    expect(rows[0].missed).toBe(200);
    expect(summary.switches[0]).toMatchObject({
      fromCardId: "a",
      toCardId: "b",
      count: 1,
      missed: 200,
    });
    expect(summary.efficiency).toBeCloseTo(100 / 300);
  });

  it("reports nothing missed when the used card is already best", async () => {
    const { summary } = await optimizePoints({
      ...base,
      transactions: [tx("1", "b")],
      cards: [card("a"), card("b")],
      calcPoints: async (c) => (c.id === "b" ? 500 : 100),
    });
    expect(summary.totalMissed).toBe(0);
    expect(summary.switches).toEqual([]);
    expect(summary.efficiency).toBe(1);
  });

  it("compares in the target currency using conversion rates", async () => {
    // b earns more raw points but in a currency worth half as much.
    const { rows } = await optimizePoints({
      ...base,
      transactions: [tx("1", "a")],
      cards: [card("a", "cur"), card("b", "cur2")],
      calcPoints: async (c) => (c.id === "a" ? 100 : 150),
    });
    expect(rows[0].missed).toBe(0); // 150*0.5=75 < 100
  });

  it("skips refunds, non-credit rows and cards with no rate", async () => {
    const debit = tx("d", "a", 50, {
      paymentMethod: { id: "a", name: "A", type: "debit_card" },
    });
    const { rows, summary } = await optimizePoints({
      ...base,
      rates: { cur: 1, cur2: null },
      transactions: [tx("r", "a", -20), debit, tx("1", "a")],
      cards: [card("a"), card("b", "cur2")],
      calcPoints: async () => 100,
    });
    // Only tx 1 is eligible; card b has no rate so it can't be compared.
    expect(rows).toHaveLength(0);
    expect(summary.skipped).toBe(1);
  });

  it("ignores misses below the minimum", async () => {
    const { summary } = await optimizePoints({
      ...base,
      transactions: [tx("1", "a")],
      cards: [card("a"), card("b")],
      calcPoints: async (c) => (c.id === "a" ? 100 : 103),
      minMissed: 5,
    });
    expect(summary.totalMissed).toBe(0);
  });

  it("nets foreign-transaction fees against miles when ranking cards", async () => {
    // b earns more gross miles but pays a 150-mile FX fee, so a is better.
    const { rows, summary } = await optimizePoints({
      ...base,
      transactions: [tx("1", "a")],
      cards: [card("a"), card("b")],
      calcPoints: async (c) => (c.id === "a" ? 100 : 200),
      feeMiles: (c) => (c.id === "b" ? 150 : 0),
    });
    expect(rows[0].best.cardId).toBe("a");
    expect(rows[0].missed).toBe(0);
    expect(summary.totalMissed).toBe(0);
  });

  it("still recommends the other card when it wins after fees", async () => {
    const { rows } = await optimizePoints({
      ...base,
      transactions: [tx("1", "a")],
      cards: [card("a"), card("b")],
      calcPoints: async (c) => (c.id === "a" ? 100 : 400),
      feeMiles: (c) => (c.id === "a" ? 60 : 0),
    });
    expect(rows[0].best.cardId).toBe("b");
    expect(rows[0].missed).toBe(400 - (100 - 60));
  });
});
