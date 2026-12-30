/**
 * Calls the `spending-insights-summary` Edge Function.
 *
 * Privacy: sends monthly/category totals, the rule-based cut candidates and
 * the top merchants (name, category, monthly amounts, purchase count) so the
 * summary can be specific. For large expenses it also sends trips (by tag,
 * split into flights/lodging/food/...) and big purchases with the user's
 * notes and tags (the user has approved this). No card/account details.
 */
import { supabase } from "@/integrations/supabase/client";
import type { MonthlyBucket } from "@/utils/insights/monthlyTrend";
import type { CutCandidate } from "@/utils/insights/cutCandidates";
import type { Currency, Transaction } from "@/types";
import { buildBigSpend, type BigSpendContext } from "@/utils/insights/bigSpend";

/**
 * Standing context from the user that the summary must respect. Edit here to
 * add more.
 */
export const AI_USER_NOTES: string[] = [
  "Cathay Pacific charges are booking-and-cancellation churn, not real spending. Exclude Cathay Pacific from the analysis and from any cut suggestions. When a refund does not match its booking, the difference is the cancellation fee the user had to pay, not a data error.",
];

export interface AiSummaryPayload {
  currency: string;
  /** Standing user instructions; treated as authoritative by the model. */
  notes: string[];
  /** Last entry may be the current, still-incomplete month (partial: true). */
  months: Array<{
    month: string;
    partial: boolean;
    total: number;
    byTier: Record<string, number>;
    topCategories: Array<{ category: string; amount: number }>;
  }>;
  merchants: Array<{
    merchant: string;
    category: string;
    totalAmount: number;
    purchases: number;
    avgPerPurchase: number;
    /** Amount per month, aligned with `months`. */
    monthly: number[];
  }>;
  /** Trips (by tag) with spend split by bucket, plus big non-trip purchases. */
  bigSpend?: BigSpendContext;
  candidates: Array<{
    rule: string;
    title: string;
    evidence: string;
    monthlySaving: number;
  }>;
}

const MAX_MERCHANTS = 25;

export function buildAiPayload(
  series: MonthlyBucket[],
  candidates: CutCandidate[],
  currency: string,
  transactions: Transaction[] = [],
  now: Date = new Date()
): AiSummaryPayload {
  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const merchantTotals = new Map<
    string,
    { category: string; total: number; count: number; monthly: number[] }
  >();
  series.forEach((b, i) => {
    for (const [name, m] of Object.entries(b.byMerchant)) {
      const cur = merchantTotals.get(name) ?? {
        category: b.merchantCategory[name] ?? "Unknown",
        total: 0,
        count: 0,
        monthly: series.map(() => 0),
      };
      cur.total += m.amount;
      cur.count += m.count;
      cur.monthly[i] = Math.round(m.amount);
      cur.category = b.merchantCategory[name] ?? cur.category;
      merchantTotals.set(name, cur);
    }
  });

  return {
    currency,
    notes: AI_USER_NOTES,
    bigSpend: buildBigSpend(
      transactions,
      currency as Currency,
      series.length,
      now
    ),
    months: series.map((b) => ({
      month: b.month,
      partial: b.month === currentKey,
      total: Math.round(b.total),
      byTier: Object.fromEntries(
        Object.entries(b.byTier).map(([k, v]) => [k, Math.round(v)])
      ),
      topCategories: Object.entries(b.byCategory)
        .sort((a, c) => c[1] - a[1])
        .slice(0, 6)
        .map(([category, amount]) => ({
          category,
          amount: Math.round(amount),
        })),
    })),
    merchants: [...merchantTotals.entries()]
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, MAX_MERCHANTS)
      .map(([merchant, m]) => ({
        merchant,
        category: m.category,
        totalAmount: Math.round(m.total),
        purchases: m.count,
        avgPerPurchase: m.count ? Math.round(m.total / m.count) : 0,
        monthly: m.monthly,
      })),
    candidates: candidates.slice(0, 10).map((c) => ({
      rule: c.rule,
      title: c.title,
      evidence: c.evidence,
      monthlySaving: Math.round(c.monthlySaving),
    })),
  };
}

export async function fetchAiSummary(
  payload: AiSummaryPayload
): Promise<string> {
  const { data, error } = await supabase.functions.invoke(
    "spending-insights-summary",
    { body: payload }
  );
  if (error) throw new Error(error.message || "AI summary failed");
  if (!data?.summary) throw new Error("AI summary returned no content");
  const text = data.summary as string;
  return data.stop_reason === "max_tokens"
    ? `${text}\n\n_The summary was cut off. Press Regenerate to try again._`
    : text;
}
