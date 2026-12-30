/**
 * Context for the AI summary on large expenses: trips (grouped by their
 * `city-month-year` tag, split into flights / lodging / food / ...) and big
 * non-trip purchases grouped by merchant with the user's notes and tags.
 * Pure functions, no React.
 */
import type { Currency, Transaction } from "@/types";
import { getEffectiveCategory } from "@/utils/categoryMapping";
import { monthKey, netAmount } from "./monthlyTrend";

/** Booking-and-cancellation churn (per the user): never real spending. */
const EXCLUDED_MERCHANTS = /cathay pacific/i;

export const BIG_SPEND = {
  /** A non-trip purchase this large (display currency) is "large". */
  largeThreshold: 300,
  maxTrips: 12,
  maxMerchantsPerTrip: 10,
  maxLargeMerchants: 15,
  maxItemsPerMerchant: 8,
  maxNotes: 8,
  noteChars: 160,
} as const;

export type SpendBucket =
  | "Flights"
  | "Lodging"
  | "Food"
  | "Transport"
  | "Shopping"
  | "Activities"
  | "Connectivity"
  | "Other";

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const TRIP_TAG = new RegExp(`^(.+)-(${MONTHS.join("|")})-(\\d{4})$`);

const AIRLINE =
  /air canada|airline|airways|westjet|flair|porter|cathay|scoot|airasia|jetstar|vietjet|bamboo air|singapore air|\bana\b|\bjal\b|delta|united air|american air|lufthansa|air france|klm|iberia|ryanair|easyjet|vueling|emirates|qatar air|turkish air/i;
const LODGING =
  /hotel|inn\b|resort|hostel|hyatt|marriott|hilton|airbnb|booking\.com|expedia|trip\.com|agoda|langham|thompson|meridien|sheraton|westin|fairmont|ritz|four seasons|accor|ihg|holiday inn|lodg|villa|motel/i;
const TRANSPORT =
  /grab|uber|lyft|taxi|cab\b|transit|metro|subway|rail|train|sncf|renfe|rental|hertz|avis|bolt|didi|gojek|bus\b|ferry|parking|presto|compass|ttc|petro|shell|esso|gas\b/i;
const CONNECTIVITY =
  /airalo|\besim\b|\bsim\b|roaming|t-mobile|telus|rogers|bell\b/i;

const FOOD_CATS = new Set([
  "Dining Out",
  "Fast Food & Takeout",
  "Food Delivery",
  "Groceries",
  "Food & Drinks",
]);
const SHOP_CATS = new Set([
  "Clothing & Shoes",
  "Beauty & Personal Care",
  "Shopping",
  "Furniture & Decor",
  "Home Essentials",
  "Hobbies & Recreation",
]);

const TAX_REFUND = /global blue|tax refund|vat refund/i;
const NOTE_LODGING = /hotel|stay|lodging|accommodation|airbnb|resort/i;
const NOTE_FLIGHT = /flight|airline|airfare/i;

export function bucketFor(
  merchant: string,
  category: string,
  notes = ""
): SpendBucket {
  // Tax refunds offset the shopping they relate to.
  if (TAX_REFUND.test(merchant)) return "Shopping";
  // The user's note says what the charge was for (e.g. an Amex Travel booking).
  if (NOTE_LODGING.test(notes)) return "Lodging";
  if (NOTE_FLIGHT.test(notes)) return "Flights";
  if (AIRLINE.test(merchant)) return "Flights";
  if (LODGING.test(merchant)) return "Lodging";
  if (CONNECTIVITY.test(merchant)) return "Connectivity";
  if (FOOD_CATS.has(category)) return "Food";
  if (category === "Transportation" || TRANSPORT.test(merchant))
    return "Transport";
  if (SHOP_CATS.has(category)) return "Shopping";
  if (category === "Entertainment") return "Activities";
  return "Other";
}

export function tripTags(tx: Transaction): string[] {
  return (tx.tags ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter((t) => TRIP_TAG.test(t));
}

/** "ho-chi-minh-city-may-2026" -> { place: "Ho Chi Minh City", month: "2026-05" } */
export function parseTripTag(tag: string) {
  const m = TRIP_TAG.exec(tag);
  if (!m) return null;
  const place = m[1]
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  const month = `${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, "0")}`;
  return { place, month };
}

const clip = (s: string) =>
  s.length > BIG_SPEND.noteChars ? `${s.slice(0, BIG_SPEND.noteChars)}…` : s;

const r = (n: number) => Math.round(n);

export interface TripSummary {
  trip: string;
  place: string;
  month: string;
  total: number;
  transactions: number;
  byBucket: Partial<Record<SpendBucket, number>>;
  merchants: Array<{
    merchant: string;
    bucket: SpendBucket;
    amount: number;
    count: number;
    /** The user's notes on this merchant's charges: what they were for. */
    notes: string[];
  }>;
  /** Number of separate purchases at airlines (bookings). */
  flightBookings: number;
  notes: string[];
}

export interface LargeMerchantSummary {
  merchant: string;
  category: string;
  total: number;
  count: number;
  items: Array<{
    date: string;
    amount: number;
    notes?: string;
    tags?: string;
    oneOff?: boolean;
  }>;
}

export interface BigSpendContext {
  trips: TripSummary[];
  largePurchases: LargeMerchantSummary[];
}

export function buildBigSpend(
  transactions: Transaction[],
  currency: Currency,
  months: number,
  now: Date = new Date()
): BigSpendContext {
  const cutoff = new Date(now.getFullYear(), now.getMonth() - months + 1, 1);
  const cutoffKey = monthKey(cutoff.toISOString());

  const live = transactions.filter(
    (t) =>
      !t.is_deleted &&
      !EXCLUDED_MERCHANTS.test(t.merchant?.name ?? "") &&
      !(t.merchant?.name ?? "").toLowerCase().includes("payment")
  );

  // ---- trips -------------------------------------------------------------
  const tripMap = new Map<string, Transaction[]>();
  for (const t of live) {
    for (const tag of tripTags(t)) {
      tripMap.set(tag, [...(tripMap.get(tag) ?? []), t]);
    }
  }

  const trips: TripSummary[] = [];
  for (const [tag, txs] of tripMap) {
    const meta = parseTripTag(tag);
    if (!meta || meta.month < cutoffKey) continue;
    const byBucket: Partial<Record<SpendBucket, number>> = {};
    const merch = new Map<
      string,
      { bucket: SpendBucket; amount: number; count: number; notes: Set<string> }
    >();
    const notes = new Set<string>();
    let total = 0;
    let flightBookings = 0;
    for (const t of txs) {
      const amt = netAmount(t, currency);
      const name = t.merchant?.name ?? "Unknown";
      const bucket = bucketFor(name, getEffectiveCategory(t), t.notes ?? "");
      total += amt;
      byBucket[bucket] = (byBucket[bucket] ?? 0) + amt;
      if (bucket === "Flights" && amt > 0) flightBookings += 1;
      const cur = merch.get(name) ?? {
        bucket,
        amount: 0,
        count: 0,
        notes: new Set<string>(),
      };
      cur.amount += amt;
      cur.count += 1;
      merch.set(name, cur);
      if (t.notes?.trim()) {
        notes.add(clip(t.notes.trim()));
        cur.notes.add(clip(t.notes.trim()));
      }
    }
    trips.push({
      trip: tag,
      place: meta.place,
      month: meta.month,
      total: r(total),
      transactions: txs.length,
      byBucket: Object.fromEntries(
        Object.entries(byBucket).map(([k, v]) => [k, r(v as number)])
      ),
      merchants: [...merch.entries()]
        .sort((a, b) => Math.abs(b[1].amount) - Math.abs(a[1].amount))
        .slice(0, BIG_SPEND.maxMerchantsPerTrip)
        .map(([merchant, m]) => ({
          merchant,
          bucket: m.bucket,
          amount: r(m.amount),
          count: m.count,
          notes: [...m.notes].slice(0, 3),
        })),
      flightBookings,
      notes: [...notes].slice(0, BIG_SPEND.maxNotes),
    });
  }
  trips.sort((a, b) => b.total - a.total);

  // ---- large non-trip purchases, grouped by merchant ------------------------
  const large = new Map<string, LargeMerchantSummary>();
  for (const t of live) {
    if (monthKey(t.date) < cutoffKey || tripTags(t).length > 0) continue;
    const amt = netAmount(t, currency);
    if (amt < BIG_SPEND.largeThreshold) continue;
    const name = t.merchant?.name ?? "Unknown";
    const cur = large.get(name) ?? {
      merchant: name,
      category: getEffectiveCategory(t),
      total: 0,
      count: 0,
      items: [],
    };
    cur.total += amt;
    cur.count += 1;
    cur.items.push({
      date: t.date.slice(0, 10),
      amount: r(amt),
      notes: t.notes?.trim() ? clip(t.notes.trim()) : undefined,
      tags: t.tags?.trim() || undefined,
      oneOff: t.excludeFromBudget || undefined,
    });
    large.set(name, cur);
  }

  const largePurchases = [...large.values()]
    .sort((a, b) => b.total - a.total)
    .slice(0, BIG_SPEND.maxLargeMerchants)
    .map((m) => ({
      ...m,
      total: r(m.total),
      items: m.items
        .sort((a, b) => b.amount - a.amount)
        .slice(0, BIG_SPEND.maxItemsPerMerchant),
    }));

  return { trips: trips.slice(0, BIG_SPEND.maxTrips), largePurchases };
}
