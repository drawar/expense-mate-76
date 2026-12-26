/**
 * Import missing Amex transactions from statements (Aug-Dec 2026):
 *   Cobalt 09-03..12-03, Gold 08-26..11-26, Platinum 09-07..12-07, Aeroplan 09-01.
 *
 * Pre-diffed against the DB (card + amount + ±3 days). NOT idempotent: run once.
 * Skipped as already present (combined/re-dated DB rows): Joyeaux 21.68 (Oct 14, DB Oct 18),
 * Gold Costco 128.44 + 5.00 (DB 133.44), Platinum Robson St 120.96 - 2.24 (DB Lululemon 118.72).
 * Offer credits are stored as reimbursement_amount on the purchase, not as separate rows.
 *
 * Run with: npx tsx src/scripts/importAmexAugDec2026Statements.ts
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
const PM = {
  cobalt: "a0c0608d-2009-49cc-976d-d9381a436dd2",
  gold: "512bbe30-d956-4c82-993f-0ce5335858b1",
  plat: "4ce46e6f-4d6a-41f5-9ecc-1ba25b556eda",
  aero: "d7c8b577-ce6a-4355-9402-c3a1ae432d53",
} as const;
type PMKey = keyof typeof PM;

interface MerchantSpec {
  name: string; // exact name (existing, or to create)
  id?: string; // explicit existing id
  create?: {
    address: string | null;
    lat?: number;
    lng?: number;
    online: boolean;
    location: string | null;
    like?: string;
    mcc?: [string, string];
  };
}
const MS: Record<string, MerchantSpec> = {
  body: { name: "Body Energy Club" },
  netflix: { name: "Netflix" },
  cineplex: { name: "Cineplex" },
  compass: { name: "Compass" },
  joyeaux: { name: "Joyeaux Cafe & Restaurant" },
  beest: { name: "Beest Ramen" },
  uberEats: { name: "Uber Eats" },
  nen: {
    name: "Nen Authentic Vietnam",
    id: "836dbc66-ce0a-4688-9ab8-5a4a3d3d9ae4",
  },
  pricesmart: { name: "PriceSmart Foods" },
  lyft: { name: "Lyft", id: "9a7d2feb-1f69-489e-a396-b001685441da" },
  doordash: { name: "DoorDash", id: "b396ab1c-30dd-4157-863f-6db3f82e8bd0" },
  wholeFoods: {
    name: "Whole Foods Market",
    id: "c45e1d3d-37eb-469f-b003-05d0746b66d6",
  },
  shoppers: { name: "Shoppers Drug Mart" },
  chexyTDN: {
    name: "Chexy (Trong Dong Nguyen)",
    id: "f29b5a7b-1c26-4574-bda2-fadbc7dd7d35",
  },
  rexall: {
    name: "Rexall Pharmacy",
    id: "51695291-aa89-4127-a713-329fa3ae4a93",
  },
  cozey: { name: "Cozey", id: "5c707f5a-6873-487d-8395-f82b0c7ddd61" },
  equinox: { name: "Equinox", id: "96699e98-acf4-4dd1-b043-3ad2e856b0a4" },
  instacart: { name: "Instacart", id: "0e8d7ee3-f9da-4cd3-ab39-4e7f4ffe53ea" },
  airFrance: { name: "Air France", id: "960b7506-2ef5-4387-8087-311a9059f3d6" },
  airCanada: { name: "Air Canada", id: "e2507365-29ca-4b36-ae31-dbd98d5382fd" },
  crave: { name: "Crave", id: "d54d4a19-9fd9-408b-9c50-5b49e3dcfb05" },
  hotelsCa: { name: "Hotels.ca", id: "4f228ac3-e4c0-484c-aa28-2daecb043120" },
  expedia: { name: "Expedia", id: "2a9fd827-73ee-49e2-b964-e6a8fc4cc040" },
  // --- new merchants ---
  onTheRun: {
    name: "Morgan Creek On The Run",
    create: {
      address: null,
      online: false,
      location: "Surrey",
      like: "Petro-Canada",
    },
  },
  tims: {
    name: "Tim Hortons",
    create: {
      address: null,
      online: false,
      location: "Surrey",
      like: "JJ Bean Coffee Roasters",
    },
  },
  sbuxHope: {
    name: "Starbucks (Hope)",
    create: {
      address: "590 Old Hope Princeton Way, Hope, BC V0X 1L4",
      lat: 49.3752564,
      lng: -121.430242,
      online: false,
      location: "Hope, BC",
      like: "JJ Bean Coffee Roasters",
    },
  },
  sbuxBanff: {
    name: "Starbucks (Banff)",
    create: {
      address: "201 Banff Ave, Banff, AB T1L 1A1",
      lat: 51.1768038,
      lng: -115.5713718,
      online: false,
      location: "Banff, AB",
      like: "JJ Bean Coffee Roasters",
    },
  },
  artCafe: {
    name: "Art Cafe",
    create: {
      address: "750 11 St SW, Calgary, AB",
      lat: 51.0465516,
      lng: -114.0883657,
      online: false,
      location: "West End, Calgary",
      like: "JJ Bean Coffee Roasters",
    },
  },
  justAnother: {
    name: "Just Another",
    create: {
      address: null,
      online: false,
      location: "Vancouver",
      like: "JJ Bean Coffee Roasters",
    },
  },
  cuchillo: {
    name: "Cuchillo",
    create: {
      address: "261 Powell St, Vancouver, BC V6A 1G3",
      lat: 49.2832876,
      lng: -123.0980745,
      online: false,
      location: "Gastown, Vancouver",
      like: "Din Tai Fung",
    },
  },
  oldXians: {
    name: "Old Xian's Food (Cambie)",
    create: {
      address: "4008 Cambie St, Vancouver, BC V5Y 2H5",
      lat: 49.2499799,
      lng: -123.1151304,
      online: false,
      location: "Riley Park, Vancouver",
      like: "Din Tai Fung",
    },
  },
  fiorDiLatte: {
    name: "Fior di Latte",
    create: {
      address: "4233 E Hastings St, Suite 100B, Burnaby, BC",
      lat: 49.2810352,
      lng: -123.0089255,
      online: false,
      location: "Burnaby Heights, Burnaby",
      like: "JJ Bean Coffee Roasters",
    },
  },
  saveOn: {
    name: "Save-On-Foods",
    create: {
      address: null,
      online: false,
      location: "Vancouver",
      like: "Whole Foods Market",
    },
  },
  article: {
    name: "Article",
    create: {
      address: "848 E Hastings St, Vancouver, BC",
      lat: 49.280916,
      lng: -123.0860693,
      online: true,
      location: "Vancouver",
      like: "Cozey",
    },
  },
  happyTree: {
    name: "The Happy Tree",
    create: {
      address: null,
      online: false,
      location: "Singapore",
      like: "Din Tai Fung",
    },
  },
  airbnb: {
    name: "Airbnb",
    create: {
      address: null,
      online: true,
      location: null,
      mcc: ["7011", "Hotels, Motels, Resorts"],
    },
  },
};
const MID: Record<string, string> = {};

interface Tx {
  pm: PMKey;
  date: string;
  m: string;
  amount: number;
  total: number;
  notes?: string;
  tags?: string;
  reimb?: number;
  cat?: string;
  mcc?: string;
  cur?: string;
  payAmount?: number;
  payCur?: string;
  fee?: boolean;
}
const T = (
  pm: PMKey,
  date: string,
  m: string,
  amount: number,
  total: number,
  x: Partial<Tx> = {}
): Tx => ({ pm, date, m, amount, total, ...x });
const AC = (date: string, amount: number, total: number, notes: string) =>
  T("aero", date, "airCanada", amount, total, {
    cat: "Travel & Vacation",
    mcc: "3009",
    notes,
  });

const txs: Tx[] = [
  // ---------- Cobalt ----------
  T("cobalt", "2026-08-04", "body", 11.54, 58),
  T("cobalt", "2026-08-04", "onTheRun", 4.98, 10, { notes: "2x Gas" }),
  T("cobalt", "2026-08-04", "tims", 9.23, 46, {
    notes: "Tim Hortons #4373, Surrey",
  }),
  T("cobalt", "2026-08-18", "body", 27.28, 136),
  T("cobalt", "2026-08-19", "netflix", 8.95, 27),
  T("cobalt", "2026-08-21", "cineplex", 90.57, 91, {
    notes: "Cineplex #8030 (1x)",
  }),
  T("cobalt", "2026-08-22", "sbuxHope", 6.04, 30),
  T("cobalt", "2026-08-24", "sbuxBanff", 7.61, 38, {
    notes: "Starbucks #04457",
  }),
  T("cobalt", "2026-08-25", "artCafe", 18.64, 93),
  T("cobalt", "2026-08-26", "body", 12.59, 63),
  T("cobalt", "2026-08-27", "body", 2.21, 11),
  T("cobalt", "2026-08-27", "body", 12.59, 63),
  T("cobalt", "2026-08-28", "joyeaux", 24.04, 120),
  T("cobalt", "2026-08-28", "compass", 100, 200),
  T("cobalt", "2026-08-29", "beest", 26.32, 132),
  T("cobalt", "2026-08-30", "uberEats", 53.8, 269),
  T("cobalt", "2026-08-31", "nen", 96.3, 482),
  T("cobalt", "2026-08-31", "pricesmart", 8.38, 42),
  T("cobalt", "2026-09-07", "body", 12.59, 63),
  T("cobalt", "2026-09-12", "joyeaux", 10.45, 52),
  T("cobalt", "2026-09-15", "justAnother", 5.72, 29),
  T("cobalt", "2026-10-06", "joyeaux", 26.51, 133),
  T("cobalt", "2026-10-18", "pricesmart", 119.99, 600),
  T("cobalt", "2026-10-19", "netflix", 8.95, 27),
  T("cobalt", "2026-10-22", "pricesmart", 25.61, 128),
  T("cobalt", "2026-10-23", "compass", 80, 160),
  T("cobalt", "2026-10-23", "pricesmart", 9.43, 47),
  T("cobalt", "2026-10-24", "cuchillo", 141.5, 708),
  T("cobalt", "2026-10-24", "lyft", 8.98, 18, {
    notes: "Lyft Standard (2x Transit)",
  }),
  T("cobalt", "2026-10-27", "joyeaux", 21.14, 106),
  T("cobalt", "2026-10-28", "oldXians", 23.51, 118),
  T("cobalt", "2026-10-29", "body", 15.74, 79),
  T("cobalt", "2026-10-30", "uberEats", 10.91, 55),
  T("cobalt", "2026-10-31", "fiorDiLatte", 10.45, 52),
  T("cobalt", "2026-10-31", "body", 6.83, 34),
  T("cobalt", "2026-11-19", "netflix", 8.95, 27),
  T("cobalt", "2026-11-20", "uberEats", 53.62, 268),
  T("cobalt", "2026-11-24", "saveOn", 145.01, 725, {
    notes: "Save-On-Foods #2275",
  }),
  T("cobalt", "2026-11-25", "uberEats", 48.56, 243),
  T("cobalt", "2026-11-28", "doordash", 48.28, 241, {
    notes: "DoorDash Supermarket",
  }),
  T("cobalt", "2026-12-01", "wholeFoods", 3.49, 17),
  T("cobalt", "2026-09-03", "fee", 15.99, 0, { fee: true }),
  T("cobalt", "2026-10-03", "fee", 15.99, 0, { fee: true }),
  T("cobalt", "2026-12-03", "fee", 15.99, 0, { fee: true }),
  // ---------- Gold (1x other, 2x groceries/drugstores) ----------
  T("gold", "2026-08-17", "shoppers", 13.43, 27, {
    notes: "Shoppers Drug Mart #224",
  }),
  T("gold", "2026-08-25", "chexyTDN", 1221, 1221, { notes: "Rent via Chexy" }),
  T("gold", "2026-08-27", "rexall", 22.39, 45, {
    notes: "Rexall #7163 Burnaby",
  }),
  T("gold", "2026-11-20", "cozey", 281.2, 281),
  T("gold", "2026-11-21", "article", 523.04, 523, { notes: "ARTICLE 06077" }),
  T("gold", "2026-11-23", "equinox", 304.5, 305, { notes: "Equinox #860" }),
  // ---------- Platinum (1x other, 2x travel) ----------
  T("plat", "2026-08-11", "happyTree", 58.21, 65, {
    cur: "SGD",
    payAmount: 65.1,
    payCur: "CAD",
    notes: "SGD 58.21 @ 1.11836",
  }),
  T("plat", "2026-09-19", "instacart", 21.28, 21, {
    cat: "Subscriptions & Memberships",
    notes: "Instacart+ subscription (Amex Offer)",
    tags: "amex-offer",
    reimb: 10,
  }),
  T("plat", "2026-10-18", "instacart", 45.89, 46, {
    notes: "Amex Offer",
    tags: "costco,amex-offer",
    reimb: 10,
  }),
  T("plat", "2026-11-06", "instacart", 51.06, 51, {
    notes: "Amex Offer",
    tags: "amex-offer",
    reimb: 10,
  }),
  T("plat", "2026-11-15", "instacart", 20.76, 21, {
    notes: "Amex Offer",
    tags: "costco,amex-offer",
    reimb: 10,
  }),
  T("plat", "2026-11-26", "airbnb", 60.51, 121, {
    cat: "Travel & Vacation",
    mcc: "7011",
    notes: "Airbnb HMCYSS2E3S (2x Travel)",
  }),
  T("plat", "2026-11-27", "airFrance", -22.6, -45, {
    cat: "Travel & Vacation",
    mcc: "3007",
    notes: "Air France refund — ticket 05723516670443, ICN→YVR (KE)",
  }),
  T("plat", "2026-11-27", "airFrance", 110, 220, {
    cat: "Travel & Vacation",
    mcc: "3007",
    notes: "Air France — ticket 05742391045996",
  }),
  // ---------- Aeroplan (statement 2026-09-01) ----------
  AC(
    "2026-08-02",
    693,
    2079,
    "Air Canada — ticket 0142333488607, YVR→SFO (C) / return YVR (P), pax LE/HOANG VAN"
  ),
  AC(
    "2026-08-02",
    101.3,
    304,
    "Air Canada — ticket 0142333513611, SEA→TPE→SGN (BR, I), pax LE/HOANG VAN"
  ),
  AC("2026-08-03", -0.5, -2, "Air Canada refund — ticket 0142332528477"),
  AC("2026-08-03", -7.9, -24, "Air Canada refund — ticket 0142332528477"),
  AC(
    "2026-08-03",
    133.17,
    400,
    "Air Canada — ticket 0142333577600, YVR→SEA (X) / TPE (BR, I), pax LE/HOANG VAN"
  ),
  AC(
    "2026-08-04",
    -101.3,
    -304,
    "Air Canada refund — ticket 0142333513611, SEA→TPE→SGN (BR, I)"
  ),
  T("aero", "2026-08-09", "crave", 11.19, 14, {
    cat: "Subscriptions & Memberships",
    mcc: "5999",
    notes: "Amazon.ca Prime Membership",
  }),
  T("aero", "2026-08-17", "hotelsCa", -1785.76, -2232, {
    cat: "Travel & Vacation",
    notes: "Hotels.ca (HOTELSCAAO) refund of Jul 12 booking",
  }),
  T("aero", "2026-08-17", "expedia", 140, 0, {
    cat: "Travel & Vacation",
    notes: "Amex Offer reversal (Hotels offer) after Hotels.ca refund",
  }),
  T("aero", "2026-08-20", "crave", 13.43, 17, {
    cat: "Subscriptions & Memberships",
    mcc: "5999",
    notes: "Via Amazon Subscription",
  }),
];

function localDate(ymd: string): string {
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
async function lastTx(merchantId: string) {
  const { data } = await supabase
    .from("transactions")
    .select("category,user_category,mcc_code")
    .eq("merchant_id", merchantId)
    .eq("is_deleted", false)
    .not("user_category", "is", null)
    .order("date", { ascending: false })
    .limit(1);
  return data?.[0] ?? null;
}
async function resolveMerchants() {
  for (const [key, spec] of Object.entries(MS)) {
    if (spec.id) {
      MID[key] = spec.id;
      continue;
    }
    const { data } = await supabase
      .from("merchants")
      .select("id")
      .ilike("name", spec.name);
    if (data && data.length === 1) {
      MID[key] = data[0].id;
      continue;
    }
    if (data && data.length > 1) {
      // pick the one used most recently
      let best = data[0].id,
        bestDate = "";
      for (const r of data) {
        const { data: t } = await supabase
          .from("transactions")
          .select("date")
          .eq("merchant_id", r.id)
          .order("date", { ascending: false })
          .limit(1);
        if (t?.[0] && t[0].date > bestDate) {
          best = r.id;
          bestDate = t[0].date;
        }
      }
      MID[key] = best;
      continue;
    }
    const c = spec.create;
    if (!c) throw new Error(`merchant not found: ${spec.name}`);
    let mcc = c.mcc;
    if (!mcc && c.like) {
      const { data: l } = await supabase
        .from("merchants")
        .select("mcc_code,mcc")
        .ilike("name", c.like)
        .limit(1);
      if (l?.[0]?.mcc_code)
        mcc = [
          l[0].mcc_code,
          (JSON.parse(l[0].mcc ?? "{}").description as string) ?? "",
        ];
    }
    const id = crypto.randomUUID();
    const { error } = await supabase.from("merchants").insert({
      id,
      name: spec.name,
      address: c.address,
      is_online: c.online,
      display_location: c.location,
      mcc: mcc ? JSON.stringify({ code: mcc[0], description: mcc[1] }) : null,
      mcc_code: mcc?.[0] ?? null,
      coordinates: c.lat != null ? { lat: c.lat, lng: c.lng } : null,
      google_maps_url: c.address
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(spec.name + ", " + c.address)}`
        : null,
    });
    if (error) throw error;
    MID[key] = id;
    console.log(`Created merchant ${spec.name}`);
  }
}

async function main() {
  await resolveMerchants();
  // Cobalt membership-fee template = most recent existing fee row
  const { data: feeRows } = await supabase
    .from("transactions")
    .select("merchant_id,category,user_category,mcc_code,notes")
    .eq("payment_method_id", PM.cobalt)
    .eq("amount", 15.99)
    .eq("is_deleted", false)
    .order("date", { ascending: false })
    .limit(1);
  const fee = feeRows![0];

  let ok = 0;
  for (const t of txs) {
    let merchantId: string,
      cat: string | undefined = t.cat,
      mcc: string | undefined = t.mcc,
      notes = t.notes ?? null;
    if (t.fee) {
      merchantId = fee.merchant_id;
      cat = fee.user_category ?? fee.category;
      mcc = fee.mcc_code ?? undefined;
      notes = fee.notes ?? "Monthly Membership Fee";
    } else {
      merchantId = MID[t.m];
      if (!cat || !mcc) {
        const l =
          (await lastTx(merchantId)) ??
          (MS[t.m].create?.like
            ? await lastTx(
                (
                  await supabase
                    .from("merchants")
                    .select("id")
                    .ilike("name", MS[t.m].create!.like!)
                    .limit(1)
                ).data![0].id
              )
            : null);
        cat = cat ?? l?.user_category ?? l?.category ?? undefined;
        mcc = mcc ?? l?.mcc_code ?? undefined;
      }
    }
    const basePts = t.total === 0 ? 0 : Math.round(t.payAmount ?? t.amount);
    const { error } = await supabase.from("transactions").insert({
      id: crypto.randomUUID(),
      user_id: USER_ID,
      date: localDate(t.date),
      merchant_id: merchantId,
      amount: t.amount,
      currency: t.cur ?? "CAD",
      payment_method_id: PM[t.pm],
      payment_amount: t.payAmount ?? t.amount,
      payment_currency: t.payCur ?? "CAD",
      total_points: t.total,
      base_points: basePts,
      bonus_points: t.total - basePts,
      is_contactless: false,
      notes,
      category: cat ?? null,
      user_category: cat ?? null,
      mcc_code: mcc ?? null,
      tags: t.tags ?? null,
      reimbursement_amount: t.reimb ?? 0,
    });
    if (error)
      console.error(`✗ ${t.pm} ${t.date} ${t.m} ${t.amount}:`, error.message);
    else {
      ok++;
      console.log(
        `✓ ${t.pm.padEnd(6)} ${t.date} ${t.m.padEnd(11)} ${String(t.amount).padStart(9)} → ${t.total}`
      );
    }
  }
  console.log(`\n${ok}/${txs.length} inserted`);

  // Corrections to existing rows
  const fix1 = await supabase
    .from("transactions")
    .update({
      amount: 201.6,
      payment_amount: 201.6,
      total_points: 202,
      base_points: 202,
      bonus_points: 0,
    })
    .eq("id", "8e34cec8-1c9d-4940-97c9-8631663df18c")
    .eq("amount", 210.6)
    .select("id");
  console.log(
    "Holt Renfrew 210.60 → 201.60 (statement):",
    fix1.error?.message ?? `${fix1.data?.length} row`
  );
  const fix2 = await supabase
    .from("transactions")
    .update({ reimbursement_amount: 10 })
    .eq("id", "2f6152a1-6502-4530-8469-261df8eada12")
    .select("id");
  console.log(
    "Gold Instacart Oct 18 offer credit $10:",
    fix2.error?.message ?? `${fix2.data?.length} row`
  );
}
main();
