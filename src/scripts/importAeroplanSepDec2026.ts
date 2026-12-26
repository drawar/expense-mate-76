/**
 * Import missing Amex Aeroplan Reserve transactions from statements
 * 2026-10-01, 2026-11-01, 2026-12-01 plus Dec 21-22 activity (screenshot).
 *
 * Already in DB (skipped): Koodo, Carter Chevrolet (combined $5,000), Costco/Instacart,
 * Amazon, Crave (Prime), Civil Resolution, BC Liquor, TaskRabbit, Instacart/TaskRabbit
 * offers (stored as reimbursement_amount on the purchase, not as separate credits).
 * Payments received are not expenses and are skipped.
 *
 * Run with: npx tsx src/scripts/importAeroplanSepDec2026.ts
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { join } from "path";

const envContent = readFileSync(join(process.cwd(), ".env"), "utf-8");
const envVars: Record<string, string> = {};
for (const line of envContent.split("\n")) {
  const match = line.match(/^([^=]+)="?([^"]*)"?$/);
  if (match) envVars[match[1]] = match[2];
}
const supabase = createClient(
  envVars.VITE_SUPABASE_URL,
  envVars.SUPABASE_SERVICE_ROLE_KEY
);

const USER_ID = "e215b298-6ea8-44b0-b7b9-8b0b0bbaeb91";
const AEROPLAN = "d7c8b577-ce6a-4355-9402-c3a1ae432d53";

const EXISTING = {
  airCanada: "e2507365-29ca-4b36-ae31-dbd98d5382fd",
  crave: "d54d4a19-9fd9-408b-9c50-5b49e3dcfb05", // used for Amazon Prime
  amazon: "2e68cd8d-3938-481f-8751-3bad60379a93",
  winners: "f2ccf56a-777b-4c54-b0e3-b3c32d646633",
  instacart: "0e8d7ee3-f9da-4cd3-ab39-4e7f4ffe53ea",
};

interface NewMerchant {
  name: string;
  address: string | null;
  lat?: number;
  lng?: number;
  mcc: string;
  mccDesc: string;
  online: boolean;
  location: string | null;
}
const NEW_MERCHANTS: Record<string, NewMerchant> = {
  titanium: {
    name: "Titanium Ford Sales",
    address: "10025 152 St, Surrey, BC V3R 4G6",
    lat: 49.1851979,
    lng: -122.8018155,
    mcc: "5511",
    mccDesc: "Car & Truck Dealers - New & Used",
    online: false,
    location: "Guildford, Surrey",
  },
  icbc: {
    name: "ICBC",
    address: null,
    mcc: "6300",
    mccDesc: "Insurance Sales, Underwriting",
    online: false,
    location: "North Vancouver",
  },
  effydesk: {
    name: "EffyDesk",
    address: "6220 McKay Ave, Burnaby, BC V5H 4M8",
    lat: 49.2289095,
    lng: -123.0035671,
    mcc: "5712",
    mccDesc: "Furniture, Home Furnishings & Equipment Stores",
    online: true,
    location: "Burnaby",
  },
};
const NEW_ID: Record<string, string> = {};

interface Tx {
  date: string;
  merchant: string;
  amount: number;
  total: number;
  category: string;
  mcc: string;
  notes?: string;
  tags?: string;
  reimb?: number;
}
const AC = (
  date: string,
  amount: number,
  total: number,
  notes: string
): Tx => ({
  date,
  merchant: "airCanada",
  amount,
  total,
  category: "Travel & Vacation",
  mcc: "3009",
  notes,
});

const txs: Tx[] = [
  // --- Statement 2026-10-01 ---
  {
    date: "2026-09-05",
    merchant: "titanium",
    amount: 500,
    total: 625,
    category: "Car & Truck Dealers - New & Used",
    mcc: "5511",
    notes: "Titanium Ford Sales 411 Surrey — deposit (refunded Sep 22)",
  },
  {
    date: "2026-09-09",
    merchant: "crave",
    amount: 11.19,
    total: 14,
    category: "Subscriptions & Memberships",
    mcc: "5999",
    notes: "Amazon.ca Prime Membership",
  },
  {
    date: "2026-09-21",
    merchant: "icbc",
    amount: 2222,
    total: 2778,
    category: "Financial Services",
    mcc: "6300",
    notes: "ICBC #10222 North Vancouver",
  },
  {
    date: "2026-09-22",
    merchant: "titanium",
    amount: -500,
    total: -625,
    category: "Car & Truck Dealers - New & Used",
    mcc: "5511",
    notes: "Titanium Ford Sales 411 Surrey — deposit refund",
  },
  // --- Statement 2026-12-01 ---
  AC(
    "2026-11-02",
    -34.42,
    -103,
    "Air Canada refund — ticket 0142333577600, YVR→SEA (X) / TPE (BR, I), pax LE/HOANG VAN"
  ),
  AC(
    "2026-11-04",
    1447.29,
    4342,
    "Air Canada — ticket 0142340357902, YVR→NRT→YVR (A), pax LE/HOANG VAN"
  ),
  AC(
    "2026-11-06",
    -1447.29,
    -4342,
    "Air Canada refund — ticket 0142340357902, YVR→NRT→YVR (A)"
  ),
  {
    date: "2026-11-09",
    merchant: "crave",
    amount: 11.19,
    total: 14,
    category: "Subscriptions & Memberships",
    mcc: "5999",
    notes: "Amazon.ca Prime Membership",
  },
  AC(
    "2026-11-10",
    2069.17,
    6208,
    "Air Canada — ticket 0142340745846, YVR→NRT→YVR (K), pax LE/HOANG VAN"
  ),
  {
    date: "2026-11-13",
    merchant: "amazon",
    amount: 26.99,
    total: 34,
    category: "Home Essentials",
    mcc: "5331",
    notes: "Amzn Mktp CA*LR11N98T3",
  },
  AC(
    "2026-11-18",
    -2069.17,
    -6208,
    "Air Canada refund — ticket 0142340745846, YVR→NRT→YVR (K)"
  ),
  AC(
    "2026-11-18",
    150.0,
    450,
    "Air Canada — ticket 0144118426364, YVR→HND (NH, I), pax LE/HOANG VAN"
  ),
  AC(
    "2026-11-19",
    -99.67,
    -299,
    "Air Canada refund — ticket 0142315121334, YVR→HND (NH, I)"
  ),
  AC(
    "2026-11-24",
    2533.82,
    7601,
    "Air Canada — ticket 0142341798665, YVR→ICN (P) / return (T), pax LE/HOANG VAN"
  ),
  AC(
    "2026-11-24",
    2505.72,
    7517,
    "Air Canada — ticket 0142341751745, YVR→NRT (G) / return (P), pax LE/HOANG VAN"
  ),
  AC(
    "2026-11-26",
    -2505.72,
    -7517,
    "Air Canada refund — ticket 0142341751745, YVR→NRT (G) / return (P)"
  ),
  {
    date: "2026-11-26",
    merchant: "winners",
    amount: 110.81,
    total: 139,
    category: "Home Essentials",
    mcc: "5651",
    notes: "Winners/HomeSense 402 Vancouver",
  },
  {
    date: "2026-11-27",
    merchant: "effydesk",
    amount: 815.36,
    total: 1019,
    category: "Furniture & Decor",
    mcc: "5712",
    notes: "Amex Offer (EffyDesk $160 credit Nov 28)",
    tags: "amex-offer",
    reimb: 160,
  },
  // --- Dec 21-22 (screenshot) ---
  {
    date: "2026-12-21",
    merchant: "instacart",
    amount: 3.86,
    total: 5,
    category: "Groceries",
    mcc: "5411",
    notes: "Amex Offer",
    tags: "costco,amex-offer",
    reimb: 10,
  },
  {
    date: "2026-12-21",
    merchant: "instacart",
    amount: 24.16,
    total: 30,
    category: "Groceries",
    mcc: "5411",
    notes: "Amex Offer",
    tags: "costco,amex-offer",
    reimb: 10,
  },
  {
    date: "2026-12-22",
    merchant: "winners",
    amount: 58.21,
    total: 73,
    category: "Home Essentials",
    mcc: "5651",
    notes: "Winners/HomeSense 402 Vancouver",
  },
];

function localDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const now = new Date();
  return new Date(
    y,
    m - 1,
    d,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds()
  ).toISOString();
}

async function ensureMerchants() {
  for (const [key, m] of Object.entries(NEW_MERCHANTS)) {
    const { data } = await supabase
      .from("merchants")
      .select("id")
      .ilike("name", m.name)
      .limit(1);
    if (data && data.length) {
      NEW_ID[key] = data[0].id;
      console.log(`Reusing ${m.name}`);
      continue;
    }
    const id = crypto.randomUUID();
    const { error } = await supabase.from("merchants").insert({
      id,
      name: m.name,
      address: m.address,
      mcc: JSON.stringify({ code: m.mcc, description: m.mccDesc }),
      mcc_code: m.mcc,
      is_online: m.online,
      display_location: m.location,
      coordinates: m.lat != null ? { lat: m.lat, lng: m.lng } : null,
      google_maps_url: m.address
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m.name + ", " + m.address)}`
        : null,
    });
    if (error) throw error;
    NEW_ID[key] = id;
    console.log(`Created ${m.name}`);
  }
}

async function main() {
  await ensureMerchants();
  let ok = 0,
    skipped = 0;
  for (const t of txs) {
    const merchantId =
      (EXISTING as Record<string, string>)[t.merchant] ?? NEW_ID[t.merchant];
    const day = new Date(t.date + "T12:00:00Z").getTime();
    const lo = new Date(day - 2 * 864e5).toISOString().slice(0, 10);
    const hi = new Date(day + 3 * 864e5).toISOString().slice(0, 10);
    const { data: dup } = await supabase
      .from("transactions")
      .select("id")
      .eq("payment_method_id", AEROPLAN)
      .eq("merchant_id", merchantId)
      .eq("amount", t.amount)
      .gte("date", lo)
      .lt("date", hi)
      .eq("is_deleted", false);
    if (dup && dup.length) {
      console.log(`– skip dup ${t.date} ${t.merchant} ${t.amount}`);
      skipped++;
      continue;
    }

    const base = Math.round(t.amount);
    const { error } = await supabase.from("transactions").insert({
      id: crypto.randomUUID(),
      user_id: USER_ID,
      date: localDate(t.date),
      merchant_id: merchantId,
      amount: t.amount,
      currency: "CAD",
      payment_method_id: AEROPLAN,
      payment_amount: t.amount,
      payment_currency: "CAD",
      total_points: t.total,
      base_points: base,
      bonus_points: t.total - base,
      is_contactless: false,
      notes: t.notes ?? null,
      category: t.category,
      user_category: t.category,
      mcc_code: t.mcc,
      tags: t.tags ?? null,
      reimbursement_amount: t.reimb ?? 0,
    });
    if (error)
      console.error(`✗ ${t.date} ${t.merchant} ${t.amount}:`, error.message);
    else {
      console.log(
        `✓ ${t.date} ${t.merchant.padEnd(10)} ${String(t.amount).padStart(9)} → ${t.total} pts`
      );
      ok++;
    }
  }
  console.log(`\nDone: ${ok} inserted, ${skipped} skipped of ${txs.length}.`);
}
main();
