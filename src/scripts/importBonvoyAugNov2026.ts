/**
 * Bonvoy statements 2026-09-02..2026-12-02: add missing txns (2x on all purchases),
 * and fix Dec Apple rows (previously entered at 1x; Bonvoy earns 2x).
 * Run with: npx tsx src/scripts/importBonvoyAugNov2026.ts
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { join } from "path";
const envVars: Record<string, string> = {};
for (const line of readFileSync(join(process.cwd(), ".env"), "utf-8").split(
  "\n"
)) {
  const m = line.match(/^([^=]+)="?([^"]*)"?$/);
  if (m) envVars[m[1]] = m[2];
}
const supabase = createClient(
  envVars.VITE_SUPABASE_URL,
  envVars.SUPABASE_SERVICE_ROLE_KEY
);
const USER_ID = "e215b298-6ea8-44b0-b7b9-8b0b0bbaeb91";
const BONVOY = "1313a61d-cbdd-4af7-a413-b2dced1a35f6";
const M = {
  chexy: "46598c82-4f5d-42cc-a30b-d53b05e27798",
  equinox: "96699e98-acf4-4dd1-b043-3ad2e856b0a4",
  apple: "cb576273-8eee-4395-9de1-7e408fc54069",
};

const txs = [
  {
    date: "2026-08-04",
    m: M.chexy,
    amount: 94.39,
    total: 189,
    cat: "Housing",
    mcc: "6513",
    notes: "Enerpro Systems via Chexy",
  },
  {
    date: "2026-08-23",
    m: M.equinox,
    amount: 304.5,
    total: 609,
    cat: "Gym & Fitness",
    mcc: "7997",
    notes: null,
  },
  {
    date: "2026-08-24",
    m: M.apple,
    amount: 1.44,
    total: 3,
    cat: "Subscriptions & Memberships",
    mcc: "4816",
    notes: "APPLE.COM/BILL",
  },
  {
    date: "2026-09-24",
    m: M.apple,
    amount: 1.44,
    total: 3,
    cat: "Subscriptions & Memberships",
    mcc: "4816",
    notes: "APPLE.COM/BILL",
  },
  {
    date: "2026-11-22",
    m: M.apple,
    amount: 4.38,
    total: 9,
    cat: "Subscriptions & Memberships",
    mcc: "4816",
    notes: "APPLE.COM/BILL",
  },
];
function localDate(ymd: string) {
  const [y, mo, d] = ymd.split("-").map(Number);
  const n = new Date();
  return new Date(
    y,
    mo - 1,
    d,
    n.getHours(),
    n.getMinutes(),
    n.getSeconds()
  ).toISOString();
}
async function main() {
  const { data: last } = await supabase
    .from("transactions")
    .select("category")
    .eq("merchant_id", M.chexy)
    .order("date", { ascending: false })
    .limit(1);
  if (last?.[0]?.category) txs[0].cat = last[0].category;
  for (const t of txs) {
    const day = new Date(t.date + "T12:00:00Z").getTime();
    const { data: dup } = await supabase
      .from("transactions")
      .select("id")
      .eq("payment_method_id", BONVOY)
      .eq("merchant_id", t.m)
      .eq("amount", t.amount)
      .gte("date", new Date(day - 2 * 864e5).toISOString())
      .lt("date", new Date(day + 3 * 864e5).toISOString())
      .eq("is_deleted", false);
    if (dup?.length) {
      console.log("– skip dup", t.date, t.amount);
      continue;
    }
    const base = Math.round(t.amount);
    const { error } = await supabase.from("transactions").insert({
      id: crypto.randomUUID(),
      user_id: USER_ID,
      date: localDate(t.date),
      merchant_id: t.m,
      amount: t.amount,
      currency: "CAD",
      payment_method_id: BONVOY,
      payment_amount: t.amount,
      payment_currency: "CAD",
      total_points: t.total,
      base_points: base,
      bonus_points: t.total - base,
      is_contactless: false,
      notes: t.notes,
      category: t.cat,
      user_category: t.cat,
      mcc_code: t.mcc,
      reimbursement_amount: 0,
    });
    console.log(
      error
        ? `✗ ${t.date} ${error.message}`
        : `✓ ${t.date} ${t.amount} → ${t.total}`
    );
  }
  // Fix Dec Apple rows to 2x
  for (const [amt, total] of [
    [26.24, 52],
    [4.47, 9],
    [3.12, 6],
    [16.8, 34],
  ] as const) {
    const base = Math.round(amt);
    const { data, error } = await supabase
      .from("transactions")
      .update({
        total_points: total,
        base_points: base,
        bonus_points: total - base,
      })
      .eq("payment_method_id", BONVOY)
      .eq("merchant_id", M.apple)
      .eq("amount", amt)
      .gte("date", "2026-12-01")
      .select("id");
    console.log(
      error
        ? `✗ fix ${amt} ${error.message}`
        : `fixed Apple ${amt} → ${total} (${data?.length} row)`
    );
  }
}
main();
