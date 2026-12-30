/**
 * Insights (Health Check): month-by-month spending trend and a ranked list
 * of what to cut. One-offs are marked by the user via the transaction's
 * "exclude from budget" flag and can be toggled out of the trend here.
 */
import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { format, parse } from "date-fns";
import { SparklesIcon } from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip as UiTooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Label } from "@/components/ui/label";
import CategoryDrilldownSheet from "@/components/dashboard/CategoryDrilldownSheet";
import { PointsOptimizationSection } from "@/components/insights/PointsOptimizationSection";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { useInsightsPage } from "@/hooks/useInsightsPage";
import { useTransactionsQuery } from "@/hooks/queries/useTransactionsQuery";
import { editTransaction } from "@/core/storage";
import {
  buildAiPayload,
  fetchAiSummary,
} from "@/core/insights/AiSummaryService";
import { getEffectiveCategory } from "@/utils/categoryMapping";
import { monthKey } from "@/utils/insights/monthlyTrend";
import {
  CUT_GROUP_META,
  groupCandidates,
} from "@/utils/insights/cutCandidates";
import type { Currency } from "@/types";

const CURRENCY: Currency = "CAD";
const TIER_COLORS = {
  Essentials: "#7C9885",
  Lifestyle: "#C9A66B",
  Other: "#9AA5B1",
} as const;

const monthLabel = (m: string) =>
  format(parse(m, "yyyy-MM", new Date()), "MMM yy");

const Insights: React.FC = () => {
  const qc = useQueryClient();
  const { formatCurrency } = useCurrencyFormatter(CURRENCY);
  const { data: allTransactions = [] } = useTransactionsQuery();
  const {
    isLoading,
    range,
    setRange,
    excludeOneOffs,
    setExcludeOneOffs,
    series,
    seriesAll,
    candidates,
    totalPotentialSaving,
    oneOffs,
  } = useInsightsPage(CURRENCY);

  const [drillCategory, setDrillCategory] = useState<string | null>(null);
  const [aiText, setAiText] = useState<string>("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Chart data: stacked tiers + trailing 3-month average of the total.
  const chartData = useMemo(
    () =>
      series.map((b, i) => {
        const window = series.slice(Math.max(0, i - 2), i + 1);
        return {
          month: monthLabel(b.month),
          Essentials: Math.round(b.byTier.Essentials),
          Lifestyle: Math.round(b.byTier.Lifestyle),
          Other: Math.round(b.byTier.Other),
          avg3: Math.round(
            window.reduce((s, x) => s + x.total, 0) / window.length
          ),
        };
      }),
    [series]
  );

  // Category × month table (top 8 categories by total in range).
  const topCategories = useMemo(() => {
    const totals: Record<string, number> = {};
    series.forEach((b) =>
      Object.entries(b.byCategory).forEach(
        ([c, v]) => (totals[c] = (totals[c] ?? 0) + v)
      )
    );
    return Object.entries(totals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([c]) => c);
  }, [series]);

  const groupedCandidates = useMemo(
    () => groupCandidates(candidates),
    [candidates]
  );
  const maxSaving = Math.max(1, ...candidates.map((c) => c.monthlySaving));

  const completed = series.slice(0, -1);
  const avgMonthly = completed.length
    ? completed.reduce((s, b) => s + b.total, 0) / completed.length
    : 0;
  const oneOffImpact =
    seriesAll.reduce((s, b) => s + b.total, 0) -
    series.reduce((s, b) => s + b.total, 0);

  const drillTransactions = useMemo(() => {
    if (!drillCategory) return [];
    const keys = new Set(series.map((b) => b.month));
    return allTransactions.filter(
      (t) =>
        keys.has(monthKey(t.date)) &&
        getEffectiveCategory(t) === drillCategory &&
        (!excludeOneOffs || !t.excludeFromBudget)
    );
  }, [drillCategory, allTransactions, series, excludeOneOffs]);

  const includeAgain = async (id: string) => {
    try {
      await editTransaction(id, { excludeFromBudget: false });
      await qc.invalidateQueries({ queryKey: ["transactions"] });
      toast.success("Included in spending again");
    } catch {
      toast.error("Could not update transaction");
    }
  };

  const generateAi = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      setAiText(
        await fetchAiSummary(
          buildAiPayload(series, candidates, CURRENCY, allTransactions)
        )
      );
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "AI summary failed");
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="min-h-screen">
      <div className="container max-w-4xl mx-auto pb-16 px-4 md:px-6">
        <div className="mt-4 mb-6">
          <h1 className="text-2xl font-medium tracking-tight text-gradient">
            Insights
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Month-by-month spending and what to cut. Mark one-off purchases in{" "}
            <Link to="/transactions" className="underline">
              Transactions
            </Link>{" "}
            (exclude from budget) to see your real run-rate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 mb-4">
          <div className="flex gap-1">
            {([6, 12] as const).map((r) => (
              <Button
                key={r}
                size="sm"
                variant={range === r ? "default" : "outline"}
                onClick={() => setRange(r)}
              >
                {r} months
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="exclude-oneoffs"
              checked={excludeOneOffs}
              onCheckedChange={setExcludeOneOffs}
            />
            <Label htmlFor="exclude-oneoffs" className="text-sm">
              Exclude marked one-offs
            </Label>
          </div>
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Card>
                <CardContent className="pt-4">
                  <p className="text-xs text-muted-foreground">Avg / month</p>
                  <p className="text-xl font-medium">
                    {formatCurrency(avgMonthly)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <p className="text-xs text-muted-foreground">
                    Marked one-offs
                  </p>
                  <p className="text-xl font-medium">
                    {formatCurrency(oneOffImpact)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {excludeOneOffs ? "excluded below" : "included below"}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <p className="text-xs text-muted-foreground">
                    Potential saving
                  </p>
                  <p className="text-xl font-medium text-[var(--color-success)]">
                    {formatCurrency(totalPotentialSaving)}/mo
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    overlaps removed
                  </p>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Monthly spending</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="month" fontSize={11} />
                    <YAxis
                      fontSize={11}
                      tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                    />
                    <Tooltip formatter={(v: number) => formatCurrency(v)} />
                    <Bar
                      dataKey="Essentials"
                      stackId="a"
                      fill={TIER_COLORS.Essentials}
                    />
                    <Bar
                      dataKey="Lifestyle"
                      stackId="a"
                      fill={TIER_COLORS.Lifestyle}
                    />
                    <Bar dataKey="Other" stackId="a" fill={TIER_COLORS.Other} />
                    <Line
                      type="monotone"
                      dataKey="avg3"
                      name="3-mo avg"
                      stroke="#444"
                      strokeDasharray="4 3"
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Where to cut{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    (est. monthly saving)
                  </span>
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  How much per month you'd save by acting on each line. Related
                  lines are folded in, so nothing is counted twice. Hover a
                  figure to see how it's calculated.
                </p>
              </CardHeader>
              <CardContent className="flex flex-col gap-6">
                {candidates.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Nothing stands out yet. Needs at least 3 completed months.
                  </p>
                )}
                {groupedCandidates.map(({ group, items, subtotal }) => (
                  <section key={group}>
                    <div className="flex items-baseline justify-between mb-2">
                      <div>
                        <h3 className="text-sm font-semibold">
                          {CUT_GROUP_META[group].label}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {CUT_GROUP_META[group].description}
                        </p>
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0 pl-3">
                        up to {formatCurrency(subtotal)}/mo
                      </span>
                    </div>
                    <div className="flex flex-col gap-3">
                      {items.map((c) => (
                        <div
                          key={c.id}
                          className={
                            c.drillCategory
                              ? "cursor-pointer rounded-md -mx-2 px-2 py-1 hover:bg-muted/50"
                              : "-mx-2 px-2 py-1"
                          }
                          onClick={() =>
                            c.drillCategory && setDrillCategory(c.drillCategory)
                          }
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-medium">{c.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {c.evidence}
                              </p>
                              <p className="text-xs mt-0.5">
                                <span className="text-muted-foreground">
                                  Do this:{" "}
                                </span>
                                {c.action}
                              </p>
                            </div>
                            <UiTooltip>
                              <TooltipTrigger asChild>
                                <div className="shrink-0 text-right">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground leading-none">
                                    Save up to
                                  </p>
                                  <p className="text-sm font-medium text-[var(--color-success)] tabular-nums">
                                    {formatCurrency(c.monthlySaving)}
                                    <span className="text-xs font-normal text-muted-foreground">
                                      /mo
                                    </span>
                                  </p>
                                </div>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-xs text-xs">
                                {c.formula}
                              </TooltipContent>
                            </UiTooltip>
                          </div>
                          <div className="mt-1.5 h-1 rounded-full bg-muted">
                            <div
                              className="h-1 rounded-full bg-[var(--color-success)]/70"
                              style={{
                                width: `${Math.max(2, (c.monthlySaving / maxSaving) * 100)}%`,
                              }}
                            />
                          </div>
                          {c.related.length > 0 && (
                            <p className="text-[11px] text-muted-foreground mt-1.5">
                              Includes (overlapping, not added again):{" "}
                              {c.related
                                .map(
                                  (r) =>
                                    `${r.category ?? r.title} ${formatCurrency(r.monthlySaving)}/mo`
                                )
                                .join(" · ")}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle className="text-base">AI summary</CardTitle>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={generateAi}
                  disabled={aiLoading}
                >
                  <SparklesIcon className="h-4 w-4 mr-1" />
                  {aiLoading ? "Thinking…" : aiText ? "Regenerate" : "Generate"}
                </Button>
              </CardHeader>
              <CardContent>
                {aiError && (
                  <p className="text-sm text-destructive">{aiError}</p>
                )}
                {aiText ? (
                  <div className="text-sm leading-relaxed [&_h2]:mt-4 [&_h2]:mb-1 [&_h2]:text-sm [&_h2]:font-semibold [&_h2:first-child]:mt-0 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mb-1.5 [&_p]:mb-2">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {aiText}
                    </ReactMarkdown>
                  </div>
                ) : (
                  !aiError && (
                    <p className="text-xs text-muted-foreground">
                      Sends monthly and category totals plus your top merchants.
                      Never notes, tags or card details.
                    </p>
                  )
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Top categories by month
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="text-xs w-full">
                  <thead>
                    <tr className="text-muted-foreground">
                      <th className="text-left font-normal pb-2 pr-3">
                        Category
                      </th>
                      {series.map((b) => (
                        <th
                          key={b.month}
                          className="text-right font-normal pb-2 px-1"
                        >
                          {monthLabel(b.month)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {topCategories.map((cat) => (
                      <tr
                        key={cat}
                        className="cursor-pointer hover:bg-muted/50"
                        onClick={() => setDrillCategory(cat)}
                      >
                        <td className="py-1 pr-3 whitespace-nowrap">{cat}</td>
                        {series.map((b) => (
                          <td
                            key={b.month}
                            className="text-right px-1 tabular-nums"
                          >
                            {b.byCategory[cat]
                              ? Math.round(b.byCategory[cat])
                              : "–"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Marked one-offs</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {oneOffs.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    None. Flag big one-time purchases (car, jewellery) as
                    “exclude from budget” in Transactions.
                  </p>
                )}
                {oneOffs.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <span>
                      {format(new Date(t.date), "MMM d, yyyy")} ·{" "}
                      {t.merchant?.name}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="tabular-nums">
                        {formatCurrency(
                          t.paymentAmount ?? t.amount,
                          t.paymentCurrency
                        )}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => includeAgain(t.id)}
                      >
                        Include again
                      </Button>
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <PointsOptimizationSection
              transactions={allTransactions}
              months={range}
            />
          </div>
        )}

        <CategoryDrilldownSheet
          open={drillCategory !== null}
          onOpenChange={(o) => !o && setDrillCategory(null)}
          categoryName={drillCategory ?? ""}
          transactions={drillTransactions}
          currency={CURRENCY}
        />
      </div>
    </div>
  );
};

export default Insights;
