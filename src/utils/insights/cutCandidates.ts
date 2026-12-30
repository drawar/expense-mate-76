/**
 * Rule-based "what to cut" suggestions over a monthly trend series.
 *
 * Each rule produces candidates with an estimated monthly saving. Candidates
 * that describe the same dollars (e.g. "Lifestyle over budget", "Lifestyle is
 * a large share" and "Travel is climbing") are merged: the largest becomes the
 * primary line and the others are attached as `related`, so totals never
 * double-count. All thresholds live in CUT_THRESHOLDS.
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
  /** Fraction of frequent-small spend assumed cuttable. */
  frequentTrim: 0.5,
} as const;

export type CutRuleId =
  | "rising-category"
  | "over-allocation"
  | "recurring"
  | "frequent-small"
  | "lifestyle-share";

export type CutGroup = "over-budget" | "trending-up" | "recurring" | "habits";

export const CUT_GROUP_META: Record<
  CutGroup,
  { label: string; description: string }
> = {
  "over-budget": {
    label: "Over budget",
    description: "Spending above what you allocated for the category.",
  },
  "trending-up": {
    label: "Trending up",
    description: "Categories that grew a lot compared with the prior 3 months.",
  },
  recurring: {
    label: "Recurring charges",
    description: "Same merchant, same amount, every month. Keep or cancel?",
  },
  habits: {
    label: "Habits",
    description: "Lots of small purchases that add up.",
  },
};

export const CUT_GROUP_ORDER: CutGroup[] = [
  "over-budget",
  "trending-up",
  "habits",
  "recurring",
];

export interface CutCandidate {
  id: string;
  rule: CutRuleId;
  group: CutGroup;
  title: string;
  /** Estimated saving per month, in display currency. */
  monthlySaving: number;
  evidence: string;
  /** Concrete next step, e.g. "Cap at $629/mo". */
  action: string;
  /** How the saving figure was calculated (for a tooltip). */
  formula: string;
  /** Category the suggestion relates to, if any. */
  category?: string;
  /** Category to open in the drill-down when the row is clicked. */
  drillCategory?: string;
  /** Overlapping candidates folded into this one (not added to totals). */
  related: CutCandidate[];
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

/** Card payments, bank fees and similar are not things you can cut. */
const NON_DISCRETIONARY_MERCHANT =
  /^(american express|amex|citibank|citi\b|maybank|rbc|td\b|cibc|bmo|scotiabank|dbs|ocbc|uob|hsbc|visa|mastercard|payment)/i;
const NON_DISCRETIONARY_CATEGORIES = new Set([
  "Financial Services",
  "Fees & Charges",
  "Cash & ATM",
]);

export function isCuttableMerchant(name: string, category: string | undefined) {
  if (NON_DISCRETIONARY_MERCHANT.test(name)) return false;
  if (category && NON_DISCRETIONARY_CATEGORIES.has(category)) return false;
  return true;
}

const parentOf = (category: string | undefined) =>
  category ? getParentCategory(category)?.name : undefined;

export function findCutCandidates({
  series,
  parentBudgets = {},
  formatMoney = (n) => `$${Math.round(n).toLocaleString()}`,
}: CutInput): CutCandidate[] {
  const T = CUT_THRESHOLDS;
  const raw: CutCandidate[] = [];
  // Use only completed months so a partial month doesn't skew averages.
  const full = series.length > 1 ? series.slice(0, -1) : series;
  if (full.length < 2) return [];

  const recent = full.slice(-3);
  const prior = full.slice(-6, -3);
  const categories = new Set(full.flatMap((b) => Object.keys(b.byCategory)));
  const merchantCategory = (m: string) => {
    for (let i = full.length - 1; i >= 0; i--) {
      const c = full[i].merchantCategory?.[m];
      if (c) return c;
    }
    return undefined;
  };

  // 1. Rising categories
  if (prior.length) {
    for (const cat of categories) {
      const recentAvg = avg(recent.map((b) => b.byCategory[cat] ?? 0));
      const priorAvg = avg(prior.map((b) => b.byCategory[cat] ?? 0));
      const delta = recentAvg - priorAvg;
      if (
        priorAvg > 0 &&
        delta / priorAvg > T.risingPct &&
        delta > T.risingMinDelta
      ) {
        raw.push({
          id: `rising:${cat}`,
          rule: "rising-category",
          group: "trending-up",
          title: `${cat} is climbing`,
          monthlySaving: delta,
          evidence: `${formatMoney(recentAvg)}/mo over the last 3 months vs ${formatMoney(priorAvg)}/mo before (+${Math.round((delta / priorAvg) * 100)}%).`,
          action: `Bring it back toward ${formatMoney(priorAvg)}/mo`,
          formula: `Last 3-month avg ${formatMoney(recentAvg)} − previous 3-month avg ${formatMoney(priorAvg)}`,
          category: cat,
          drillCategory: cat,
          related: [],
        });
      }
    }
  }

  // 2. Over allocation (budgets are set per parent category)
  const parentNames = new Set(
    [...categories].map((c) => parentOf(c)).filter(Boolean) as string[]
  );
  for (const parent of parentNames) {
    const budget = parentBudgets[parent];
    if (!budget) continue;
    const perMonth = recent.map((b) =>
      Object.entries(b.byCategory)
        .filter(([c]) => parentOf(c) === parent)
        .reduce((sum, [, v]) => sum + v, 0)
    );
    const recentAvg = avg(perMonth);
    if (recentAvg > budget) {
      const topCategory = [...categories]
        .filter((c) => parentOf(c) === parent)
        .map((c) => ({
          c,
          v: avg(recent.map((b) => b.byCategory[c] ?? 0)),
        }))
        .sort((a, b) => b.v - a.v)[0]?.c;
      raw.push({
        id: `over:${parent}`,
        rule: "over-allocation",
        group: "over-budget",
        title: `${parent} is over its allocation`,
        monthlySaving: recentAvg - budget,
        evidence: `Averaging ${formatMoney(recentAvg)}/mo against a ${formatMoney(budget)}/mo allocation.`,
        action: `Cap ${parent} at ${formatMoney(budget)}/mo`,
        formula: `Last 3-month avg ${formatMoney(recentAvg)} − allocation ${formatMoney(budget)}`,
        category: parent,
        drillCategory: topCategory,
        related: [],
      });
    }
  }

  // 3. Recurring merchants (subscription creep)
  const lastN = full.slice(-T.recurringMonths);
  if (lastN.length === T.recurringMonths) {
    const merchants = new Set(lastN.flatMap((b) => Object.keys(b.byMerchant)));
    for (const m of merchants) {
      if (!isCuttableMerchant(m, merchantCategory(m))) continue;
      const amounts = lastN.map((b) => b.byMerchant[m]?.amount ?? 0);
      if (amounts.some((a) => a <= 0)) continue;
      const mean = avg(amounts);
      const stable = amounts.every(
        (a) => Math.abs(a - mean) / mean <= T.recurringVariance
      );
      if (stable) {
        raw.push({
          id: `recurring:${m}`,
          rule: "recurring",
          group: "recurring",
          title: `${m} recurs every month`,
          monthlySaving: mean,
          evidence: `~${formatMoney(mean)} for ${T.recurringMonths} months running.`,
          action: "Review, and cancel if unused",
          formula: `Average monthly charge ${formatMoney(mean)} (full amount if cancelled)`,
          drillCategory: merchantCategory(m),
          related: [],
        });
      }
    }
  }

  // 4. Frequent small spend
  const merchants = new Set(recent.flatMap((b) => Object.keys(b.byMerchant)));
  for (const m of merchants) {
    if (!isCuttableMerchant(m, merchantCategory(m))) continue;
    const count = recent.reduce((s, b) => s + (b.byMerchant[m]?.count ?? 0), 0);
    const total = recent.reduce(
      (s, b) => s + (b.byMerchant[m]?.amount ?? 0),
      0
    );
    if (count >= T.frequentMinCount && total / count <= T.frequentMaxAvg) {
      const monthly = total / recent.length;
      raw.push({
        id: `frequent:${m}`,
        rule: "frequent-small",
        group: "habits",
        title: `Frequent small spend at ${m}`,
        monthlySaving: monthly * T.frequentTrim,
        evidence: `${count} purchases in 3 months averaging ${formatMoney(total / count)} (${formatMoney(monthly)}/mo).`,
        action: `Halve it to ~${formatMoney(monthly * (1 - T.frequentTrim))}/mo`,
        formula: `${Math.round(T.frequentTrim * 100)}% of ${formatMoney(monthly)}/mo (assumes you can halve it)`,
        drillCategory: merchantCategory(m),
        related: [],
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
      .slice(0, 3);
    raw.push({
      id: "lifestyle-share",
      rule: "lifestyle-share",
      group: "over-budget",
      title: "Lifestyle spending is a large share",
      monthlySaving: monthlyExcess,
      evidence: `Lifestyle is ${Math.round((lifestyle / recentTotal) * 100)}% of spend (target ${Math.round(T.lifestyleTargetShare * 100)}%). Biggest: ${top.map((x) => `${x.c} (${formatMoney(x.v)}/mo)`).join(", ")}.`,
      action: `Trim Lifestyle toward ${Math.round(T.lifestyleTargetShare * 100)}% of spend`,
      formula: `Lifestyle above ${Math.round(T.lifestyleTargetShare * 100)}% of total, per month`,
      category: "Lifestyle",
      drillCategory: top[0]?.c,
      related: [],
    });
  }

  return mergeOverlaps(raw.filter((c) => c.monthlySaving > 0));
}

/**
 * Fold overlapping candidates together so totals don't double-count.
 *  - Candidates about the same parent category (over-budget and
 *    lifestyle-share): keep the largest, attach the others as related.
 *  - Rising categories inside a parent that already has an over-budget line:
 *    they're the drivers of that line, so attach them as related.
 */
function mergeOverlaps(candidates: CutCandidate[]): CutCandidate[] {
  const byValue = (a: CutCandidate, b: CutCandidate) =>
    b.monthlySaving - a.monthlySaving;

  const parentLevel = candidates
    .filter((c) => c.rule === "over-allocation" || c.rule === "lifestyle-share")
    .sort(byValue);
  const primaries = new Map<string, CutCandidate>();
  const absorbed = new Set<string>();

  for (const c of parentLevel) {
    const parent = c.category!;
    const existing = primaries.get(parent);
    if (existing) {
      existing.related.push(c);
      absorbed.add(c.id);
    } else {
      primaries.set(parent, c);
    }
  }

  for (const c of candidates.filter((x) => x.rule === "rising-category")) {
    const primary = primaries.get(parentOf(c.category) ?? "");
    if (primary) {
      primary.related.push(c);
      absorbed.add(c.id);
    }
  }

  return candidates
    .filter((c) => !absorbed.has(c.id))
    .map((c) => ({ ...c, related: [...c.related].sort(byValue) }))
    .sort(byValue);
}

/** Sum of primary candidates only (related lines are already inside them). */
export function totalMonthlySaving(candidates: CutCandidate[]): number {
  return candidates.reduce((s, c) => s + c.monthlySaving, 0);
}

export function groupCandidates(
  candidates: CutCandidate[]
): Array<{ group: CutGroup; items: CutCandidate[]; subtotal: number }> {
  return CUT_GROUP_ORDER.map((group) => {
    const items = candidates.filter((c) => c.group === group);
    return { group, items, subtotal: totalMonthlySaving(items) };
  }).filter((g) => g.items.length > 0);
}
