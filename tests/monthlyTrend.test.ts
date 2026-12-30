import {
  buildMonthlyTrend,
  lastMonthKeys,
} from "../src/utils/insights/monthlyTrend";
import { findCutCandidates } from "../src/utils/insights/cutCandidates";
import type { Transaction } from "../src/types";

const NOW = new Date(2026, 5, 15); // Jun 15 2026

const tx = (o: Partial<Transaction> & { date: string; amount: number }) =>
  ({
    id: Math.random().toString(),
    merchant: { name: o.merchant?.name ?? "Shop" },
    currency: "CAD",
    paymentCurrency: "CAD",
    paymentAmount: o.amount,
    userCategory: "Dining Out",
    ...o,
  }) as unknown as Transaction;

const opts = {
  currency: "CAD" as const,
  excludeOneOffs: false,
  months: 6,
  now: NOW,
};

describe("buildMonthlyTrend", () => {
  it("returns one bucket per month, oldest first", () => {
    const s = buildMonthlyTrend([], opts);
    expect(s.map((b) => b.month)).toEqual(lastMonthKeys(6, NOW));
    expect(s[5].month).toBe("2026-06");
  });

  it("nets refunds and reimbursements", () => {
    const s = buildMonthlyTrend(
      [
        tx({
          date: "2026-05-10T12:00:00",
          amount: 100,
          reimbursementAmount: 10,
        }),
        tx({ date: "2026-05-12T12:00:00", amount: -30 }),
      ],
      opts
    );
    expect(s[4].total).toBeCloseTo(60);
  });

  it("clamps a refund-only category at zero", () => {
    const s = buildMonthlyTrend(
      [tx({ date: "2026-05-10T12:00:00", amount: -30 })],
      opts
    );
    expect(s[4].byCategory["Dining Out"]).toBe(0);
    expect(s[4].total).toBe(0);
  });

  it("excludes flagged one-offs only when asked", () => {
    const rows = [
      tx({
        date: "2026-05-10T12:00:00",
        amount: 5000,
        excludeFromBudget: true,
      }),
      tx({ date: "2026-05-11T12:00:00", amount: 50 }),
    ];
    expect(buildMonthlyTrend(rows, opts)[4].total).toBe(5050);
    expect(
      buildMonthlyTrend(rows, { ...opts, excludeOneOffs: true })[4].total
    ).toBe(50);
  });

  it("converts foreign payment currencies", () => {
    const s = buildMonthlyTrend(
      [
        tx({
          date: "2026-05-10T12:00:00",
          amount: 100,
          paymentCurrency: "USD",
        }),
      ],
      opts
    );
    expect(s[4].total).toBeGreaterThan(100);
  });

  it("ignores deleted rows and rows outside the window", () => {
    const s = buildMonthlyTrend(
      [
        tx({ date: "2026-05-10T12:00:00", amount: 100, is_deleted: true }),
        tx({ date: "2025-01-10T12:00:00", amount: 100 }),
      ],
      opts
    );
    expect(s.reduce((t, b) => t + b.total, 0)).toBe(0);
  });
});

const flatten = (cs: ReturnType<typeof findCutCandidates>) =>
  cs.flatMap((c) => [c, ...c.related]);

describe("findCutCandidates", () => {
  const series = (vals: number[], cat = "Dining Out") =>
    vals.map((v, i) => ({
      month: `2026-0${i + 1}`,
      total: v,
      txCount: 1,
      byCategory: { [cat]: v },
      byTier: { Essentials: 0, Lifestyle: v, Other: 0 },
      byMerchant: { [cat]: { amount: v, count: 1 } },
      merchantCategory: { [cat]: cat },
    }));

  it("flags a rising category", () => {
    // 6 full months + partial current month
    const r = findCutCandidates({
      series: series([100, 100, 100, 200, 200, 200, 50]),
    });
    expect(flatten(r).some((c) => c.rule === "rising-category")).toBe(true);
  });

  it("stays silent on flat, small spend", () => {
    const r = findCutCandidates({
      series: series([100, 100, 100, 100, 100, 100, 50]),
      parentBudgets: { Lifestyle: 500 },
    });
    expect(
      r.filter(
        (c) => c.rule === "rising-category" || c.rule === "over-allocation"
      )
    ).toEqual([]);
  });

  it("flags over-allocation", () => {
    const r = findCutCandidates({
      series: series([300, 300, 300, 300, 300, 300, 10]),
      parentBudgets: { Lifestyle: 200 },
    });
    const c = flatten(r).find((x) => x.rule === "over-allocation");
    expect(c?.monthlySaving).toBeCloseTo(100);
  });

  it("is ranked by monthly saving", () => {
    const r = findCutCandidates({
      series: series([100, 100, 100, 400, 400, 400, 0]),
      parentBudgets: { Lifestyle: 350 },
    });
    for (let i = 1; i < r.length; i++)
      expect(r[i - 1].monthlySaving).toBeGreaterThanOrEqual(r[i].monthlySaving);
  });

  it("merges overlapping parent-level and rising lines so totals don't double-count", () => {
    const mk = (m: string, travel: number, dining: number) => ({
      month: m,
      total: travel + dining,
      txCount: 2,
      byCategory: { "Travel & Vacation": travel, "Dining Out": dining },
      byTier: { Essentials: 0, Lifestyle: travel + dining, Other: 0 },
      byMerchant: {},
      merchantCategory: {},
    });
    const r = findCutCandidates({
      series: [
        mk("2026-01", 500, 200),
        mk("2026-02", 500, 200),
        mk("2026-03", 500, 200),
        mk("2026-04", 2000, 200),
        mk("2026-05", 2000, 200),
        mk("2026-06", 2000, 200),
        mk("2026-07", 0, 0),
      ],
      parentBudgets: { Lifestyle: 600 },
    });
    const over = r.find((c) => c.rule === "over-allocation");
    expect(over).toBeDefined();
    // Travel climbing is folded into the Lifestyle over-allocation line.
    expect(r.some((c) => c.rule === "rising-category")).toBe(false);
    expect(over!.related.some((c) => c.rule === "rising-category")).toBe(true);
  });

  it("does not suggest cancelling card payments as subscriptions", () => {
    const mk = (m: string) => ({
      month: m,
      total: 16,
      txCount: 1,
      byCategory: { "Financial Services": 16 },
      byTier: { Essentials: 0, Lifestyle: 0, Other: 16 },
      byMerchant: { "American Express": { amount: 16, count: 1 } },
      merchantCategory: { "American Express": "Financial Services" },
    });
    const r = findCutCandidates({
      series: ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"].map(mk),
    });
    expect(r.some((c) => c.rule === "recurring")).toBe(false);
  });
});
