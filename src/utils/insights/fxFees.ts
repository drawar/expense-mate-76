/**
 * Foreign-transaction fee assumptions, by the card's own currency.
 *
 * The app does not store FX fees per card, so these are explicit assumptions.
 * Edit here (or add per-card overrides by payment method id) if a card differs.
 */
export const FX_FEE_RATE_BY_CARD_CURRENCY: Record<string, number> = {
  /** All Singapore cards charge 3.25% (confirmed by the user). */
  SGD: 0.0325,
  /** Typical Canadian card (Amex Canada, most Mastercard/Visa): 2.5%. Unverified per card. */
  CAD: 0.025,
};

/** Overrides keyed by payment method id, e.g. a no-FX-fee card. */
export const FX_FEE_RATE_OVERRIDES: Record<string, number> = {};

export function fxFeeRate(card: { id: string; currency?: string }): number {
  return (
    FX_FEE_RATE_OVERRIDES[card.id] ??
    FX_FEE_RATE_BY_CARD_CURRENCY[card.currency ?? "CAD"] ??
    0
  );
}

/** Default value of one target mile in cents, used to net fees against miles. */
export const DEFAULT_CENTS_PER_MILE = 1.8;
