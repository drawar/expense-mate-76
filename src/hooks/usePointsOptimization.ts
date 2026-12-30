/**
 * Wires the pure points-optimization logic to the app's reward engine:
 * RewardService for per-card points, ConversionService for converting every
 * card's reward currency into one target miles currency.
 */
import { useCallback, useState } from "react";
import { DateTime } from "luxon";

import { ConversionService } from "@/core/currency/ConversionService";
import { CurrencyService } from "@/core/currency";
import { rewardService } from "@/core/rewards/RewardService";
import { initializeRewardSystem } from "@/core/rewards";
import type { CalculationInput } from "@/core/rewards/types";
import { getEffectiveCategory } from "@/utils/categoryMapping";
import {
  optimizePoints,
  type OptimizationCard,
  type OptimizationSummary,
  type TransactionOptimization,
} from "@/utils/insights/pointsOptimization";
import { DEFAULT_CENTS_PER_MILE, fxFeeRate } from "@/utils/insights/fxFees";
import type { Currency, PaymentMethod, Transaction } from "@/types";

/** Newest-first cap, to keep the analysis responsive. */
export const MAX_ANALYZED = 500;
const MIN_AMOUNT = 5;

export interface PointsOptimizationResult {
  rows: TransactionOptimization[];
  summary: OptimizationSummary;
  /** Eligible transactions in range before the MAX_ANALYZED cap. */
  eligibleTotal: number;
}

type Status = "idle" | "running" | "done" | "error";

export function usePointsOptimization() {
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<PointsOptimizationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (
      transactions: Transaction[],
      paymentMethods: PaymentMethod[],
      targetCurrencyId: string,
      centsPerMile: number = DEFAULT_CENTS_PER_MILE
    ) => {
      setStatus("running");
      setError(null);
      setProgress({ done: 0, total: 0 });
      try {
        await initializeRewardSystem();
        const conversion = ConversionService.getInstance();

        // Active credit cards, each with its reward currency resolved.
        const cards: OptimizationCard[] = [];
        for (const pm of paymentMethods.filter(
          (p) => p.active && p.type === "credit_card"
        )) {
          let rewardCurrencyId = pm.rewardCurrencyId ?? null;
          if (!rewardCurrencyId) {
            const rc = await conversion.getRewardCurrencyByIssuer(pm.issuer);
            rewardCurrencyId = rc?.id ?? null;
          }
          cards.push({
            id: pm.id,
            name: pm.nickname || pm.name,
            rewardCurrencyId,
            paymentMethod: pm,
          });
        }

        // Conversion rate of every involved reward currency to the target.
        const rates: Record<string, number | null> = {};
        const currencyIds = new Set<string>(
          cards.map((c) => c.rewardCurrencyId).filter(Boolean) as string[]
        );
        // Cards used historically but no longer active.
        for (const tx of transactions) {
          if (tx.paymentMethod?.rewardCurrencyId)
            currencyIds.add(tx.paymentMethod.rewardCurrencyId);
        }
        for (const id of currencyIds) {
          rates[id] =
            id === targetCurrencyId
              ? 1
              : await conversion.getConversionRateById(id, targetCurrencyId);
        }

        const eligible = transactions
          .filter(
            (t) =>
              !t.is_deleted &&
              t.amount >= MIN_AMOUNT &&
              t.paymentMethod?.type === "credit_card"
          )
          .sort((a, b) => b.date.localeCompare(a.date));
        const sample = eligible.slice(0, MAX_ANALYZED);

        // Statement amount in a card's own currency (undefined if the purchase
        // is already in that currency, i.e. not a foreign transaction).
        const statementAmount = (card: OptimizationCard, tx: Transaction) => {
          const cardCurrency = (card.paymentMethod.currency ||
            "CAD") as Currency;
          if (tx.currency === cardCurrency) return undefined;
          return {
            cardCurrency,
            amount:
              cardCurrency === tx.paymentCurrency
                ? tx.paymentAmount
                : CurrencyService.convert(
                    tx.paymentAmount,
                    tx.paymentCurrency,
                    cardCurrency
                  ),
          };
        };

        // FX fee on this card for this purchase, in target miles. Cash value
        // of a mile is `centsPerMile` (CAD).
        const feeMiles = (card: OptimizationCard, tx: Transaction) => {
          const stmt = statementAmount(card, tx);
          if (!stmt) return 0;
          const feeCad = CurrencyService.convert(
            stmt.amount * fxFeeRate(card.paymentMethod),
            stmt.cardCurrency,
            "CAD"
          );
          return feeCad / (centsPerMile / 100);
        };

        const calcPoints = async (card: OptimizationCard, tx: Transaction) => {
          const stmt = statementAmount(card, tx);
          const convertedAmount = stmt?.amount;
          const convertedCurrency = stmt?.cardCurrency;
          const input: CalculationInput = {
            amount: tx.amount,
            currency: tx.currency,
            convertedAmount,
            convertedCurrency,
            paymentMethod: {
              id: card.paymentMethod.id,
              issuer: card.paymentMethod.issuer,
              name: card.paymentMethod.name,
              pointsCurrency: card.paymentMethod.pointsCurrency,
              cardCatalogId: card.paymentMethod.cardCatalogId,
            },
            mcc: tx.mccCode || tx.merchant?.mcc?.code,
            merchantName: tx.merchant?.name || "",
            transactionType: "purchase",
            isOnline: tx.merchant?.isOnline || false,
            isContactless: tx.isContactless,
            date: DateTime.fromISO(tx.date),
          };
          const res = await rewardService.calculateRewards(input);
          return res.totalPoints;
        };

        const { rows, summary } = await optimizePoints({
          transactions: sample,
          cards,
          calcPoints,
          rates,
          getCategory: getEffectiveCategory,
          feeMiles,
          onProgress: (done, total) => setProgress({ done, total }),
        });
        setResult({ rows, summary, eligibleTotal: eligible.length });
        setStatus("done");
      } catch (e) {
        console.error("Points optimization failed:", e);
        setError(e instanceof Error ? e.message : "Analysis failed");
        setStatus("error");
      }
    },
    []
  );

  return { status, progress, result, error, run };
}
