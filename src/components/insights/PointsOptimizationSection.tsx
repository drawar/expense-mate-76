/**
 * "Points Optimization": re-runs every transaction through every active
 * credit card's reward rules and shows where a different card would have
 * earned more, in one target miles currency.
 */
import React, { useMemo, useState } from "react";
import { format, subMonths } from "date-fns";
import { ArrowRightIcon, CoinsIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MilesCurrencySelector } from "@/components/simulator/MilesCurrencySelector";
import { usePaymentMethods } from "@/hooks/usePaymentMethods";
import {
  MAX_ANALYZED,
  usePointsOptimization,
} from "@/hooks/usePointsOptimization";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_CENTS_PER_MILE,
  FX_FEE_RATE_BY_CARD_CURRENCY,
} from "@/utils/insights/fxFees";
import type { Transaction } from "@/types";
import { findRecurringHabits } from "@/utils/insights/recurringHabits";

interface Props {
  transactions: Transaction[];
  months: number;
}

const fmt = (n: number) => Math.round(n).toLocaleString();

export const PointsOptimizationSection: React.FC<Props> = ({
  transactions,
  months,
}) => {
  const { paymentMethods } = usePaymentMethods();
  const [targetId, setTargetId] = useState("");
  const [centsPerMile, setCentsPerMile] = useState(DEFAULT_CENTS_PER_MILE);
  const { status, progress, result, error, run } = usePointsOptimization();

  const inRange = useMemo(() => {
    const cutoff = subMonths(new Date(), months).toISOString();
    return transactions.filter((t) => t.date >= cutoff);
  }, [transactions, months]);

  const summary = result?.summary;
  const habits = useMemo(
    () => (result ? findRecurringHabits(result.rows) : []),
    [result]
  );
  const alreadyBestCount = habits.filter((h) => h.alreadyBest).length;

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="text-base">Points Optimization</CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Re-runs each purchase on your last {months} months through every
            active credit card's rules and compares the miles earned, in one
            currency, net of foreign-transaction fees (
            {Object.entries(FX_FEE_RATE_BY_CARD_CURRENCY)
              .map(([cur, r]) => `${cur} cards ${(r * 100).toFixed(2)}%`)
              .join(", ")}
            ; fees are converted to miles at the value you set). Monthly caps
            aren't applied, so savings are an upper bound.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2 shrink-0">
          <MilesCurrencySelector value={targetId} onChange={setTargetId} />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            1 mile is worth
            <Input
              type="number"
              step="0.1"
              min="0.1"
              value={centsPerMile}
              onChange={(e) => setCentsPerMile(Number(e.target.value) || 0)}
              className="h-8 w-16 text-right"
            />
            ¢
          </label>
          <Button
            size="sm"
            variant="outline"
            disabled={!targetId || status === "running"}
            onClick={() => run(inRange, paymentMethods, targetId, centsPerMile)}
          >
            <CoinsIcon className="h-4 w-4 mr-1" />
            {status === "running"
              ? `Analyzing ${progress.done}/${progress.total}…`
              : result
                ? "Re-run"
                : "Analyze"}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-6">
        {status === "error" && (
          <p className="text-sm text-destructive">{error}</p>
        )}
        {status === "idle" && (
          <p className="text-sm text-muted-foreground">
            Pick a miles currency and press Analyze.
          </p>
        )}

        {summary && result && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <p className="text-xs text-muted-foreground">Earned</p>
                <p className="text-xl font-medium">
                  {fmt(summary.totalActual)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Missed</p>
                <p className="text-xl font-medium text-[var(--color-success)]">
                  +{fmt(summary.totalMissed)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Efficiency</p>
                <p className="text-xl font-medium">
                  {Math.round(summary.efficiency * 100)}%
                </p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground -mt-3">
              Analyzed {summary.analyzed} of {result.eligibleTotal} eligible
              purchases
              {result.eligibleTotal > MAX_ANALYZED
                ? ` (newest ${MAX_ANALYZED})`
                : ""}
              {summary.skipped > 0
                ? `; ${summary.skipped} skipped (no comparable rules)`
                : ""}
              .
            </p>

            {habits.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No recurring merchants found in this window.
              </p>
            ) : (
              <section>
                <h3 className="text-sm font-semibold">
                  Recurring habits: best card going forward
                </h3>
                <p className="text-xs text-muted-foreground mb-2">
                  Merchants you keep coming back to, with the next purchase
                  predicted from your usual interval.
                  {alreadyBestCount > 0
                    ? ` ${alreadyBestCount} of ${habits.length} are already on their best card.`
                    : ""}
                </p>
                <div className="flex flex-col gap-3">
                  {habits
                    .filter((h) => !h.alreadyBest)
                    .slice(0, 10)
                    .map((h) => (
                      <div
                        key={h.merchant}
                        className="flex items-start justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium truncate">{h.merchant}</p>
                          <p className="flex flex-wrap items-center gap-1.5 text-xs">
                            {h.currentCardName}
                            <ArrowRightIcon className="h-3 w-3 text-muted-foreground" />
                            <span className="font-medium">
                              {h.bestCardName}
                            </span>
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {h.count} purchases, about every{" "}
                            {Math.round(h.medianIntervalDays)} days, avg{" "}
                            {fmt(h.avgAmount)} {h.amountCurrency}. Next likely ~
                            {format(h.nextExpected, "MMM d")}.
                          </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums text-[var(--color-success)]">
                          +{fmt(h.monthlyGain)}/mo
                          <p className="text-xs text-muted-foreground">
                            ~{fmt(h.annualGain)}/yr
                          </p>
                        </div>
                      </div>
                    ))}
                  {alreadyBestCount === habits.length && (
                    <p className="text-sm text-muted-foreground">
                      All your recurring merchants are on the best card.
                    </p>
                  )}
                </div>
              </section>
            )}

            {summary.byCategory.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold mb-2">
                  Where you lose the most
                </h3>
                <div className="flex flex-col gap-1">
                  {summary.byCategory.slice(0, 6).map((c) => (
                    <div
                      key={c.category}
                      className="flex justify-between text-sm"
                    >
                      <span>
                        {c.category}{" "}
                        <span className="text-xs text-muted-foreground">
                          ({c.count})
                        </span>
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        +{fmt(c.missed)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {summary.topMisses.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold mb-2">Biggest misses</h3>
                <div className="overflow-x-auto">
                  <table className="text-xs w-full">
                    <thead>
                      <tr className="text-muted-foreground text-left">
                        <th className="font-normal pb-2 pr-3">Date</th>
                        <th className="font-normal pb-2 pr-3">Merchant</th>
                        <th className="font-normal pb-2 pr-3">Used</th>
                        <th className="font-normal pb-2 pr-3">Best</th>
                        <th className="font-normal pb-2 text-right">Missed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.topMisses.map((r) => (
                        <tr key={r.transaction.id}>
                          <td className="py-1 pr-3 whitespace-nowrap">
                            {format(new Date(r.transaction.date), "MMM d")}
                          </td>
                          <td className="py-1 pr-3">
                            {r.transaction.merchant?.name}
                          </td>
                          <td className="py-1 pr-3 whitespace-nowrap">
                            {r.actual.cardName} ({fmt(r.actual.net)})
                          </td>
                          <td className="py-1 pr-3 whitespace-nowrap">
                            {r.best.cardName} ({fmt(r.best.net)})
                          </td>
                          <td className="py-1 text-right tabular-nums text-[var(--color-success)]">
                            +{fmt(r.missed)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <p className="text-[11px] text-muted-foreground">
              Doesn't account for merchant acceptance (e.g. Costco takes only
              Visa/Mastercard), annual fees, or point values beyond the
              conversion rates in your catalog. FX fee rates are assumptions set
              in src/utils/insights/fxFees.ts.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default PointsOptimizationSection;
