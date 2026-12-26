/**
 * Cathay World Elite Mastercard CSV (Jun 2025 - May 2026) import.
 * Skips declined rows and payments; dedupes vs existing rows (|amount| within +-6 days, any sign).
 * Foreign rows: currency from country, amount = CAD charge (original FX amount unknown).
 * Points: Cathay Pacific merchant 4x, non-CAD 2x, else 1x; ceil amount, floor points; credits/fees 0.
 * Usage: npx tsx src/scripts/importCathayWorldElite2025_2026Csv.ts [--apply]
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync } from "fs";
import { homedir } from "os";
const env: Record<string, string> = {};
for (const l of readFileSync(".env", "utf-8").split("\n")) {
  const m = l.match(/^([^=]+)="?([^"]*)"?$/);
  if (m) env[m[1]] = m[2];
}
const s = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const APPLY = process.argv.includes("--apply");
const USER_ID = "e215b298-6ea8-44b0-b7b9-8b0b0bbaeb91";
const PM = "eee547db-2649-491c-82f8-dd1f8494c470";
const FX: Record<string, string> = {
  KOR: "KRW",
  HKG: "HKD",
  FRA: "EUR",
  DEU: "EUR",
  SGP: "SGD",
  USA: "USD",
  GBR: "GBP",
  JPN: "JPY",
};
const localDate = (ymd: string) => {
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
};

type Spec = {
  m: string;
  cat: string;
  mcc: string;
  online?: boolean;
  addr?: string;
  lat?: number;
  lng?: number;
  loc?: string;
  note?: string;
};
const RULES: [RegExp, Spec][] = [
  [
    /^CATHAYPA|^CATHAY PA |^CATHAY PACIFIC/i,
    { m: "Cathay Pacific", cat: "Travel & Vacation", mcc: "3099" },
  ],
  [
    /JALCHALYEOJIN/i,
    { m: "Jalchalyeojin Bada", cat: "Dining Out", mcc: "5812", loc: "Seoul" },
  ],
  [/KIMGANE/i, { m: "Kimgane", cat: "Dining Out", mcc: "5812", loc: "Seoul" }],
  [
    /SEOUL TRANSPORTATION/i,
    {
      m: "Seoul Transportation",
      cat: "Transportation",
      mcc: "4111",
      loc: "Seoul",
    },
  ],
  [
    /SEOUL SAMGYETANG/i,
    { m: "Seoul Samgyetang", cat: "Dining Out", mcc: "5812", loc: "Seoul" },
  ],
  [
    /SSIYU\(CU\)/i,
    { m: "CU Sinsajoongang", cat: "Groceries", mcc: "5411", loc: "Seoul" },
  ],
  [
    /EBISU YA/i,
    {
      m: "Ebisu Ya Udon",
      cat: "Dining Out",
      mcc: "5812",
      loc: "Euljiro, Seoul",
    },
  ],
  [
    /EULJI BAEKTAN/i,
    {
      m: "Eulji Baektan BBQ",
      cat: "Dining Out",
      mcc: "5812",
      loc: "Euljiro, Seoul",
    },
  ],
  [
    /INTERCITY BUS/i,
    { m: "Intercity Bus", cat: "Transportation", mcc: "4131", loc: "Seongnam" },
  ],
  [
    /T MOBILE HOTSPOT/i,
    { m: "T-Mobile Hotspot", cat: "Phone", mcc: "4814", online: true },
  ],
  [
    /LONG WIN BUS/i,
    { m: "Long Win Bus", cat: "Transportation", mcc: "4111", loc: "Hong Kong" },
  ],
  [/^CITYBUS/i, { m: "Citybus A25", cat: "Transportation", mcc: "4111" }],
  [/^AIRALO/i, { m: "Airalo", cat: "Phone", mcc: "4814" }],
  [/^IMMD/i, { m: "Hong Kong E-Visa", cat: "Financial Services", mcc: "9399" }],
  [/^T&T/i, { m: "T&T Supermarket", cat: "Groceries", mcc: "5411" }],
  [/FABLE HOME/i, { m: "Fable Home", cat: "Furniture & Decor", mcc: "5950" }],
  [
    /META STORE/i,
    { m: "Meta Store", cat: "Electronics", mcc: "5732", online: true },
  ],
  [/^OAKLEY/i, { m: "Oakley", cat: "Hobbies & Recreation", mcc: "5941" }],
  [
    /^APPLE\.COM/i,
    {
      m: "Apple iCloud Subscription",
      cat: "Subscriptions & Memberships",
      mcc: "4816",
    },
  ],
  [
    /TACC COMMUNITY/i,
    {
      m: "TACC Community Centre",
      cat: "Gym & Fitness",
      mcc: "7997",
      addr: "65 E 6th Ave, New Westminster, BC",
      lat: 49.2211383,
      lng: -122.9075939,
      loc: "New Westminster",
    },
  ],
  [/CITY AVENUE/i, { m: "City Avenue Market", cat: "Groceries", mcc: "5411" }],
  [
    /^SEATS\.AERO/i,
    {
      m: "Seats.aero Monthly Subscription",
      cat: "Subscriptions & Memberships",
      mcc: "5734",
    },
  ],
  [/SHENG SIONG/i, { m: "Sheng Shiong", cat: "Groceries", mcc: "5411" }],
  [/^PHO 14/i, { m: "Pho 14", cat: "Dining Out", mcc: "5812", loc: "Paris" }],
  [
    /CARREFOUR CITY/i,
    { m: "Carrefour City", cat: "Groceries", mcc: "5411", loc: "Paris" },
  ],
  [
    /^SONDER/i,
    { m: "Sonder", cat: "Travel & Vacation", mcc: "7011", online: true },
  ],
  [
    /NOOROONGJI/i,
    {
      m: "Nooroongji Books",
      cat: "Shopping",
      mcc: "5942",
      addr: "1666 Johnston St, Unit 6, Vancouver, BC V6H 3S2",
      lat: 49.271934,
      lng: -123.135606,
      loc: "Granville Island, Vancouver",
    },
  ],
  [
    /BON MACARON/i,
    {
      m: "Bon Macaron Patisserie",
      cat: "Dining Out",
      mcc: "5462",
      addr: "1669 Johnston St, Vancouver, BC V6H 3R9",
      lat: 49.272211,
      lng: -123.1350855,
      loc: "Granville Island, Vancouver",
    },
  ],
  [/NEPTOON/i, { m: "Neptoon Records", cat: "Shopping", mcc: "5735" }],
  [
    /^VF SERVICES/i,
    { m: "VF Services Canada", cat: "Shopping", mcc: "5651", online: true },
  ],
  [
    /CSRA US\*EMBASSY/i,
    {
      m: "US Embassy Visa Fee (CSRA)",
      cat: "Government",
      mcc: "9399",
      online: true,
    },
  ],
  [/^AIRBNB/i, { m: "Airbnb", cat: "Travel & Vacation", mcc: "7011" }],
  [/^MTR\*LYFT|^LYFT/i, { m: "Lyft", cat: "Ride Share", mcc: "4121" }],
  [
    /NARITA AIRPORT/i,
    {
      m: "Narita Airport",
      cat: "Travel & Vacation",
      mcc: "4582",
      loc: "Tokyo",
    },
  ],
  [
    /CRATE AND BARREL|CRATE&BARREL/i,
    {
      m: "Crate & Barrel",
      cat: "Furniture & Decor",
      mcc: "5719",
      addr: "650 W 41st Ave, Vancouver, BC V5Z 2M9",
      lat: 49.2317271,
      lng: -123.1181177,
      loc: "Oakridge, Vancouver",
    },
  ],
  [/^ARTICLE/i, { m: "Article", cat: "Furniture & Decor", mcc: "5712" }],
  [
    /ACM SIG/i,
    {
      m: "ACM SIG Conferences",
      cat: "Professional Development",
      mcc: "8299",
      online: true,
    },
  ],
  [
    /WINNERS\/HOMESENSE/i,
    { m: "Winners/HomeSense", cat: "Shopping", mcc: "5651" },
  ],
  [/^UBER/i, { m: "Uber", cat: "Ride Share", mcc: "4121" }],
  [
    /^GOOGLE \*/i,
    {
      m: "Google One",
      cat: "Subscriptions & Memberships",
      mcc: "5734",
      online: true,
    },
  ],
  [
    /^ANNUAL CARD FEE/i,
    {
      m: "Neo Financial",
      cat: "Financial Services",
      mcc: "6012",
      note: "Annual Fee",
    },
  ],
];

function parseCsv(path: string) {
  return readFileSync(path, "utf-8")
    .replace(/^\uFEFF/, "")
    .trim()
    .split("\n")
    .slice(1)
    .map((l) => {
      const m = l.trim().match(/^([^,]*),([^,]*),([^,]*),(.*),(-?[\d.]+)$/)!;
      return {
        date: m[1],
        status: m[3],
        desc: m[4].replace(/\s+/g, " ").trim(),
        amt: Number(m[5]),
      };
    });
}
async function merchant(sp: Spec) {
  const { data } = await s
    .from("merchants")
    .select("id,name")
    .ilike("name", sp.m)
    .limit(1);
  if (data?.length) return data[0].id as string;
  if (!APPLY) return "NEW";
  const id = crypto.randomUUID();
  const { error } = await s.from("merchants").insert({
    id,
    name: sp.m,
    address: sp.addr ?? null,
    is_online: !!sp.online,
    mcc: JSON.stringify({ code: sp.mcc, description: sp.cat }),
    mcc_code: sp.mcc,
    coordinates: sp.lat ? { lat: sp.lat, lng: sp.lng } : null,
    display_location: sp.online ? "Online" : (sp.loc ?? null),
  });
  if (error) throw error;
  console.log(`  + merchant ${sp.m}${sp.addr ? "" : " (no address)"}`);
  return id;
}
(async () => {
  const dir = `${homedir()}/Downloads`;
  const f = readdirSync(dir).find(
    (x) =>
      x.startsWith("CathayWorldElite") &&
      x.endsWith(
        process.argv.find((a) => a.endsWith(".csv")) ??
          "2025-06-01_2026-06-01.csv"
      )
  )!;
  const { data: snap } = await s
    .from("transactions")
    .select("date,payment_amount")
    .eq("payment_method_id", PM)
    .eq("is_deleted", false);
  const rows = parseCsv(`${dir}/${f}`).filter(
    (r) =>
      r.status === "Posted" && !/^Payment (Received|Reversal)/i.test(r.desc)
  );
  let added = 0,
    skipped = 0;
  for (const r of rows) {
    const sp = RULES.find(([re]) => re.test(r.desc))?.[1];
    if (!sp) {
      console.log("!! no rule:", r.desc);
      continue;
    }
    const country = r.desc.match(/\b([A-Z]{3})$/)?.[1];
    const cur = country && FX[country] ? FX[country] : "CAD";
    const credit = r.amt > 0;
    const amount = Math.round(-r.amt * 100) / 100; // purchases positive, credits negative
    const abs = Math.abs(amount);
    const day = new Date(r.date + "T12:00:00Z").getTime();
    const dup = (snap ?? []).filter(
      (x) =>
        Math.abs(Math.abs(x.payment_amount) - abs) < 0.005 &&
        Math.abs(new Date(x.date).getTime() - day) < 6.5 * 864e5
    );
    if (dup?.length) {
      console.log(`– dup  ${r.date} ${amount} ${sp.m}`);
      skipped++;
      continue;
    }
    const isCathay = sp.m === "Cathay Pacific";
    const mult = isCathay ? 4 : cur !== "CAD" ? 2 : 1;
    const noPts = credit || sp.m === "Neo Financial";
    const base = noPts ? 0 : Math.ceil(abs);
    const bonus = noPts ? 0 : Math.ceil(abs) * (mult - 1);
    const mid = await merchant(sp);
    const notes = [
      sp.note ?? (credit ? "Refund/credit" : ""),
      cur !== "CAD"
        ? "Foreign: amount is CAD charge (original FX amount unknown)"
        : "",
      `CSV: ${r.desc}`,
    ]
      .filter(Boolean)
      .join(" — ");
    console.log(
      `${APPLY ? "✓" : "+"} ${r.date} ${String(amount).padStart(9)} ${cur} ${sp.m.padEnd(28)} ${base + bonus} pts`
    );
    if (APPLY) {
      const { error } = await s.from("transactions").insert({
        id: crypto.randomUUID(),
        user_id: USER_ID,
        date: localDate(r.date),
        merchant_id: mid,
        amount,
        currency: cur,
        payment_method_id: PM,
        payment_amount: amount,
        payment_currency: "CAD",
        total_points: base + bonus,
        base_points: base,
        bonus_points: bonus,
        is_contactless: false,
        notes,
        category: sp.cat,
        user_category: sp.cat,
        mcc_code: sp.mcc,
        reimbursement_amount: 0,
      });
      if (error) console.log("  ✗", error.message);
    }
    added++;
  }
  console.log(
    `${APPLY ? "applied" : "dry-run"}: ${added} to add, ${skipped} duplicates skipped`
  );
})();
