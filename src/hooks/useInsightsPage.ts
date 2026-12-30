/**
 * Data hook for the Insights page: month-by-month trend + rule-based cut
 * candidates over the user's transactions.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { subMonths, format, endOfMonth } from "date-fns";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useTransactionsQuery } from "@/hooks/queries/useTransactionsQuery";
import { calcWindowBudgetForKey } from "@/hooks/useMonthlyBudgetTarget";
import { CurrencyService } from "@/core/currency";
import {
  buildMonthlyTrend,
  type MonthlyBucket,
} from "@/utils/insights/monthlyTrend";
import {
  findCutCandidates,
  totalMonthlySaving,
  type CutCandidate,
} from "@/utils/insights/cutCandidates";
import { PARENT_CATEGORIES } from "@/utils/constants/categories";
import type { Currency, Transaction } from "@/types";

export type TrendRange = 6 | 12;

interface UseInsightsPageResult {
  isLoading: boolean;
  range: TrendRange;
  setRange: (r: TrendRange) => void;
  excludeOneOffs: boolean;
  setExcludeOneOffs: (v: boolean) => void;
  series: MonthlyBucket[];
  /** Same range, regardless of the toggle — used to show what one-offs add. */
  seriesAll: MonthlyBucket[];
  candidates: CutCandidate[];
  totalPotentialSaving: number;
  /** Transactions currently flagged as one-offs, newest first. */
  oneOffs: Transaction[];
  parentBudgets: Record<string, number>;
}

/** Average monthly budget per parent category over the last 3 full months. */
function useParentBudgets(currency: Currency) {
  const { user } = useAuth();
  const to = format(endOfMonth(subMonths(new Date(), 1)), "yyyy-MM-dd");
  const from = format(
    new Date(
      subMonths(new Date(), 3).getFullYear(),
      subMonths(new Date(), 3).getMonth(),
      1
    ),
    "yyyy-MM-dd"
  );
  return useQuery({
    queryKey: [
      "insights_parent_budgets",
      user?.id ?? "anon",
      currency,
      from,
      to,
    ],
    enabled: !!user?.id,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await supabase
        .from("budget_periods")
        .select("period_start, period_end, allocations")
        .eq("user_id", user!.id)
        .eq("currency", currency)
        .lte("period_start", to)
        .gte("period_end", from);
      if (error) throw error;
      const periods = (data ?? []).map((r) => ({
        period_start: r.period_start,
        period_end: r.period_end,
        allocations: (r.allocations as Record<string, number>) ?? {},
      }));
      const out: Record<string, number> = {};
      for (const parent of PARENT_CATEGORIES) {
        const total = calcWindowBudgetForKey(periods, from, to, parent.id);
        if (total > 0) out[parent.name] = total / 3;
      }
      return out;
    },
  });
}

export function useInsightsPage(currency: Currency): UseInsightsPageResult {
  const { data: transactions = [], isLoading: txLoading } =
    useTransactionsQuery();
  const { data: parentBudgets = {}, isLoading: budgetLoading } =
    useParentBudgets(currency);
  const [range, setRange] = useState<TrendRange>(12);
  const [excludeOneOffs, setExcludeOneOffs] = useState(true);

  const series = useMemo(
    () =>
      buildMonthlyTrend(transactions, {
        currency,
        excludeOneOffs,
        months: range,
      }),
    [transactions, currency, excludeOneOffs, range]
  );
  const seriesAll = useMemo(
    () =>
      buildMonthlyTrend(transactions, {
        currency,
        excludeOneOffs: false,
        months: range,
      }),
    [transactions, currency, range]
  );

  const candidates = useMemo(
    () =>
      findCutCandidates({
        series,
        parentBudgets,
        formatMoney: (n) => CurrencyService.format(Math.round(n), currency),
      }),
    [series, parentBudgets, currency]
  );

  const oneOffs = useMemo(
    () =>
      transactions
        .filter((t) => t.excludeFromBudget && !t.is_deleted)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions]
  );

  return {
    isLoading: txLoading || budgetLoading,
    range,
    setRange,
    excludeOneOffs,
    setExcludeOneOffs,
    series,
    seriesAll,
    candidates,
    totalPotentialSaving: totalMonthlySaving(candidates),
    oneOffs,
    parentBudgets,
  };
}
