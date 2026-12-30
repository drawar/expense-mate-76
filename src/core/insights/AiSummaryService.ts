/**
 * Calls the `spending-insights-summary` Edge Function.
 *
 * Privacy: only aggregates are sent (monthly totals, category totals and the
 * rule-based cut candidates). No merchant names, notes, tags or transaction
 * rows leave the device.
 */
import { supabase } from "@/integrations/supabase/client";
import type { MonthlyBucket } from "@/utils/insights/monthlyTrend";
import type { CutCandidate } from "@/utils/insights/cutCandidates";

export interface AiSummaryPayload {
  currency: string;
  months: Array<{
    month: string;
    total: number;
    byTier: Record<string, number>;
    topCategories: Array<{ category: string; amount: number }>;
  }>;
  candidates: Array<{
    rule: string;
    title: string;
    monthlySaving: number;
    category?: string;
  }>;
}

export function buildAiPayload(
  series: MonthlyBucket[],
  candidates: CutCandidate[],
  currency: string
): AiSummaryPayload {
  return {
    currency,
    months: series.map((b) => ({
      month: b.month,
      total: Math.round(b.total),
      byTier: Object.fromEntries(
        Object.entries(b.byTier).map(([k, v]) => [k, Math.round(v)])
      ),
      topCategories: Object.entries(b.byCategory)
        .sort((a, c) => c[1] - a[1])
        .slice(0, 5)
        .map(([category, amount]) => ({
          category,
          amount: Math.round(amount),
        })),
    })),
    // Titles can embed merchant names (recurring / frequent rules), so only
    // send category-level candidates' titles; others are reduced to the rule.
    candidates: candidates.slice(0, 8).map((c) => ({
      rule: c.rule,
      title: c.category ? c.title : c.rule,
      monthlySaving: Math.round(c.monthlySaving),
      category: c.category,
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
  return data.summary as string;
}
