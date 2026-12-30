/**
 * Calls the `spending-insights-summary` Edge Function.
 *
 * Privacy: sends monthly/category totals, the rule-based cut candidates and
 * the top merchants (name, category, monthly amounts, purchase count) so the
 * summary can be specific. No notes, tags, card/account details or
 * individual transactions are sent.
 */
import { supabase } from "@/integrations/supabase/client";
import type { MonthlyBucket } from "@/utils/insights/monthlyTrend";
import type { CutCandidate } from "@/utils/insights/cutCandidates";

export interface AiSummaryPayload {
  currency: string;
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
