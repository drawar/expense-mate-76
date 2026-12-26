/**
 * Import Dec 2026 pending activity (screenshots) for Cobalt, Platinum, Bonvoy, Gold.

 * Run with: npx tsx src/scripts/importAmexDec2026Screens.ts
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

const PM = {
  cobalt: "a0c0608d-2009-49cc-976d-d9381a436dd2",
  plat: "4ce46e6f-4d6a-41f5-9ecc-1ba25b556eda",
  bonvoy: "1313a61d-cbdd-4af7-a413-b2dced1a35f6",
  gold: "512bbe30-d956-4c82-993f-0ce5335858b1",
};
const MID = {
  wholeFoods: "c45e1d3d-37eb-469f-b003-05d0746b66d6",
  doordash: "b396ab1c-30dd-4157-863f-6db3f82e8bd0",
  netflix: "aca2c8b2-43ca-4184-bb14-fe90b3451e72",
  instacart: "0e8d7ee3-f9da-4cd3-ab39-4e7f4ffe53ea",
  apple: "cb576273-8eee-4395-9de1-7e408fc54069",
  chexyHydro: "8f1d507b-f248-47a7-b9a7-d8f0e590a30a",
  equinox: "96699e98-acf4-4dd1-b043-3ad2e856b0a4",
  cozey: "5c707f5a-6873-487d-8395-f82b0c7ddd61",
  koodo: "73d7c55f-df2b-4928-92ac-12dcfa170961",
} as Record<string, string>;

interface Tx {
  pm: keyof typeof PM;
  date: string;
  m: string;
  amount: number;
  total: number;
  cat: string;
  mcc: string;
  notes?: string;
  tags?: string;
  reimb?: number;
}
const T = (
  pm: keyof typeof PM,
  date: string,
  m: string,
  amount: number,
  total: number,
  cat: string,
  mcc: string,
  extra: Partial<Tx> = {}
): Tx => ({ pm, date, m, amount, total, cat, mcc, ...extra });

const txs: Tx[] = [
  // Cobalt (5x food/groceries, 3x streaming)
  T(
    "cobalt",
    "2026-12-19",
    "netflix",
    8.95,
    27,
    "Subscriptions & Memberships",
    "4899",
    { notes: "3x Eligible Streaming" }
  ),
  T(
    "cobalt",
    "2026-12-19",
    "doordash",
    10.49,
    52,
    "Subscriptions & Memberships",
    "5812",
    { notes: "DoorDash DashPass (5x Eligible Food/Drink)" }
  ),
  T("cobalt", "2026-12-19", "doordash", 57.16, 286, "Food Delivery", "5812", {
    notes: "DoorDash DashMart (5x Eligible Food/Drink)",
  }),
  T("cobalt", "2026-12-21", "wholeFoods", 15.5, 78, "Groceries", "5411", {
    notes: "5x Eligible Food/Drink",
  }),
  T("cobalt", "2026-12-22", "wholeFoods", 27.13, 136, "Groceries", "5411", {
    notes: "5x Eligible Food/Drink",
  }),
  T("cobalt", "2026-12-22", "wholeFoods", 12.26, 61, "Groceries", "5411", {
    notes: "5x Eligible Food/Drink",
  }),
  // Platinum (1x)
  T("plat", "2026-12-12", "instacart", 37.3, 37, "Groceries", "5411", {
    notes: "Amex Offer",
    tags: "costco,amex-offer",
    reimb: 10,
  }),
  // Bonvoy (1x)
  T(
    "bonvoy",
    "2026-12-07",
    "apple",
    26.24,
    26,
    "Subscriptions & Memberships",
    "4816",
    { notes: "APPLE.COM/BILL" }
  ),
  T(
    "bonvoy",
    "2026-12-22",
    "apple",
    4.47,
    4,
    "Subscriptions & Memberships",
    "4816",
    { notes: "APPLE.COM/BILL" }
  ),
  T(
    "bonvoy",
    "2026-12-23",
    "apple",
    3.12,
    3,
    "Subscriptions & Memberships",
    "4816",
    { notes: "APPLE.COM/BILL" }
  ),
  T(
    "bonvoy",
    "2026-12-24",
    "apple",
    16.8,
    17,
    "Subscriptions & Memberships",
    "4816",
    { notes: "APPLE.COM/BILL" }
  ),
  // Gold (1x other)
  T("gold", "2026-12-13", "koodo", 33.6, 34, "Utilities", "4814", {
    notes: "Koodo Airtime",
  }),
  T("gold", "2026-12-14", "cozey", -221.2, -221, "Furniture & Decor", "5712", {
    notes: "Cozey refund",
  }),
  T("gold", "2026-12-23", "telus", 89.6, 90, "Utilities", "4814", {
    notes: "TELUS Communications",
  }),
  T("gold", "2026-12-23", "equinox", 304.5, 305, "Gym & Fitness", "7997", {
    notes: "Equinox #860 Vancouver",
  }),
  T("gold", "2026-12-24", "chexyHydro", 60.62, 61, "Utilities", "4900", {
    notes: "BC Hydro via Chexy",
  }),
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

async function main() {
  // Telus merchant
  const { data: tl } = await supabase
    .from("merchants")
    .select("id")
    .ilike("name", "Telus")
    .limit(1);
  if (tl && tl.length) MID.telus = tl[0].id;
  else {
    MID.telus = crypto.randomUUID();
    const { error } = await supabase
      .from("merchants")
      .insert({
        id: MID.telus,
        name: "Telus",
        address: null,
        mcc: JSON.stringify({
          code: "4814",
          description: "Telecommunication Services",
        }),
        mcc_code: "4814",
        is_online: true,
      });
    if (error) throw error;
    console.log("Created Telus");
  }
  let ok = 0,
    skipped = 0;
  for (const t of txs) {
    const merchantId = MID[t.m];
    const day = new Date(t.date + "T12:00:00Z").getTime();
    const lo = new Date(day - 2 * 864e5).toISOString().slice(0, 10);
    const hi = new Date(day + 3 * 864e5).toISOString().slice(0, 10);
    const { data: dup } = await supabase
      .from("transactions")
      .select("id")
      .eq("payment_method_id", PM[t.pm])
      .eq("merchant_id", merchantId)
      .eq("amount", t.amount)
      .gte("date", lo)
      .lt("date", hi)
      .eq("is_deleted", false);
    if (dup && dup.length) {
      console.log(`– skip dup ${t.date} ${t.m} ${t.amount}`);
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
      payment_method_id: PM[t.pm],
      payment_amount: t.amount,
      payment_currency: "CAD",
      total_points: t.total,
      base_points: base,
      bonus_points: t.total - base,
      is_contactless: false,
      notes: t.notes ?? null,
      category: t.cat,
      user_category: t.cat,
      mcc_code: t.mcc,
      tags: t.tags ?? null,
      reimbursement_amount: t.reimb ?? 0,
    });
    if (error) console.error(`✗ ${t.date} ${t.m} ${t.amount}:`, error.message);
    else {
      console.log(
        `✓ ${t.pm.padEnd(7)} ${t.date} ${t.m.padEnd(11)} ${String(t.amount).padStart(8)} → ${t.total}`
      );
      ok++;
    }
  }
  console.log(`\nDone: ${ok} inserted, ${skipped} skipped of ${txs.length}.`);
}
main();
