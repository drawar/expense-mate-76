/**
 * Rule-based "what to cut" suggestions over a monthly trend series.
 * Each rule returns candidates with an estimated monthly saving; the result
 * is ranked by saving. All thresholds live in CUT_THRESHOLDS.
 */
import {
  getParentCategory,
  getSpendingTier,
} from "@/utils/constants/categories";
import type { MonthlyBucket } from "./monthlyTrend";

export const CUT_THRESHOLDS = {
  /** Rising category: recent 3-mo avg vs prior 3-mo avg. */
  risingPct: 0.25,
  risingMinDelta: 50,
  /** Frequent small spend: >= count in the last 3 months, avg below cap. */
  frequentMinCount: 6,
  frequentMaxAvg: 40,
  /** Recurring: same merchant in this many consecutive recent months. */
  recurringMonths: 3,
  recurringVariance: 0.15,
  /** Lifestyle tier share target (fraction of total). */
  lifestyleTargetShare: 0.35,
  /** Assumed saving rate when trimming a rule's target. */
  trimRate: 0.25,
} as const;

export type CutRuleId =
  | "rising-category"
  | "over-allocation"
  | "recurring"
  | "frequent-small"
  | "lifestyle-share";

export interface CutCandidate {
  id: string;
  rule: CutRuleId;
  title: string;
  /** Estimated saving per month, in display currency. */
  monthlySaving: number;
  evidence: string;
  /** Category the suggestion relates to, if any (for drill-down). */
  category?: string;
}

export interface CutInput {
  /** Oldest-first monthly buckets; the last bucket may be the current partial month. */
  series: MonthlyBucket[];
  /** Monthly budget per PARENT category name (e.g. "Lifestyle"), display currency. */
  parentBudgets?: Record<string, number>;
  formatMoney?: (n: number) => string;
}

const avg = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

export function findCutCandidates({
  series,
  parentBudgets = {},
  formatMoney = (n) => `$${Math.round(n).toLocaleString()}`,
}: CutInput): CutCandidate[] {
  const T = CUT_THRESHOLDS;
  const out: CutCandidate[] = [];
  // Use only completed months so a partial month doesn't skew averages.
  const full = series.length > 1 ? series.slice(0, -1) : series;
  if (full.length < 2) return out;

  const recent = full.slice(-3);
  const prior = full.slice(-6, -3);
  const categories = new Set(full.flatMap((b) => Object.keys(b.byCategory)));

  // 1. Rising categories + 2. over allocation
  for (const cat of categories) {
    const recentAvg = avg(recent.map((b) => b.byCategory[cat] ?? 0));
    if (prior.length) {
      const priorAvg = avg(prior.map((b) => b.byCategory[cat] ?? 0));
      const delta = recentAvg - priorAvg;
      if (
        priorAvg > 0 &&
        delta / priorAvg > T.risingPct &&
        delta > T.risingMinDelta
      ) {
        out.push({
          id: `rising:${cat}`,
          rule: "rising-category",
          title: `${cat} is climbing`,
          monthlySaving: delta,
          evidence: `${formatMoney(recentAvg)}/mo over the last 3 months vs ${formatMoney(priorAvg)}/mo before (+${Math.round((delta / priorAvg) * 100)}%).`,
          category: cat,
        });
      }
    }
  }

  // 2. Over allocation (budgets are set per parent category)
  const parentNames = new Set(
    [...categories]
      .map((c) => getParentCategory(c)?.name)
      .filter(Boolean) as string[]
  );
  for (const parent of parentNames) {
    const budget = parentBudgets[parent];
    if (!budget) continue;
    const recentAvg = avg(
      recent.map((b) =>
        Object.entries(b.byCategory)
          .filter(([c]) => getParentCategory(c)?.name === parent)
          .reduce((sum, [, v]) => sum + v, 0)
      )
    );
    if (recentAvg > budget) {
      out.push({
        id: `over:${parent}`,
        rule: "over-allocation",
        title: `${parent} is over its allocation`,
        monthlySaving: recentAvg - budget,
        evidence: `Averaging ${formatMoney(recentAvg)}/mo against a ${formatMoney(budget)}/mo allocation.`,
        category: parent,
      });
    }
  }

  // 3. Recurring merchants (subscription creep)
  const lastN = full.slice(-T.recurringMonths);
  if (lastN.length === T.recurringMonths) {
    const merchants = new Set(lastN.flatMap((b) => Object.keys(b.byMerchant)));
    for (const m of merchants) {
      const amounts = lastN.map((b) => b.byMerchant[m]?.amount ?? 0);
      if (amounts.some((a) => a <= 0)) continue;
      const mean = avg(amounts);
      const stable = amounts.every(
        (a) => Math.abs(a - mean) / mean <= T.recurringVariance
      );
      if (stable) {
        out.push({
          id: `recurring:${m}`,
          rule: "recurring",
          title: `${m} recurs every month`,
          monthlySaving: mean,
          evidence: `~${formatMoney(mean)} for ${T.recurringMonths} months running. Worth keeping?`,
        });
      }
    }
  }

  // 4. Frequent small spend
  const merchants = new Set(recent.flatMap((b) => Object.keys(b.byMerchant)));
  for (const m of merchants) {
    const count = recent.reduce((s, b) => s + (b.byMerchant[m]?.count ?? 0), 0);
    const total = recent.reduce(
      (s, b) => s + (b.byMerchant[m]?.amount ?? 0),
      0
    );
    if (count >= T.frequentMinCount && total / count <= T.frequentMaxAvg) {
      out.push({
        id: `frequent:${m}`,
        rule: "frequent-small",
        title: `Frequent small spend at ${m}`,
        monthlySaving: (total / recent.length) * T.trimRate * 2,
        evidence: `${count} purchases in 3 months averaging ${formatMoney(total / count)} (${formatMoney(total / recent.length)}/mo).`,
      });
    }
  }

  // 5. Lifestyle share
  const recentTotal = recent.reduce((s, b) => s + b.total, 0);
  const lifestyle = recent.reduce((s, b) => s + b.byTier.Lifestyle, 0);
  if (recentTotal > 0 && lifestyle / recentTotal > T.lifestyleTargetShare) {
    const monthlyExcess =
      (lifestyle - recentTotal * T.lifestyleTargetShare) / recent.length;
    const top = [...categories]
      .filter((c) => getSpendingTier(c) === "Lifestyle")
      .map((c) => ({ c, v: avg(recent.map((b) => b.byCategory[c] ?? 0)) }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 3)
      .map((x) => `${x.c} (${formatMoney(x.v)}/mo)`)
      .join(", ");
    out.push({
      id: "lifestyle-share",
      rule: "lifestyle-share",
      title: "Lifestyle spending is a large share",
      monthlySaving: monthlyExcess,
      evidence: `Lifestyle is ${Math.round((lifestyle / recentTotal) * 100)}% of spend (target ${Math.round(T.lifestyleTargetShare * 100)}%). Biggest: ${top}.`,
    });
  }

  return out
    .filter((c) => c.monthlySaving > 0)
    .sort((a, b) => b.monthlySaving - a.monthlySaving);
}
