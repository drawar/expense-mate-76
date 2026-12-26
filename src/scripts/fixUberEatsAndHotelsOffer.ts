/** Soft-delete duplicate Oct 15 Uber Eats row; record Hotels.ca $140 Amex Offer (reimbursement) + its reversal. */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
const env: Record<string, string> = {};
for (const l of readFileSync(".env", "utf-8").split("\n")) {
  const m = l.match(/^([^=]+)="?([^"]*)"?$/);
  if (m) env[m[1]] = m[2];
}
const s = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
(async () => {
  const a = await s
    .from("transactions")
    .update({ is_deleted: true, deleted_at: new Date().toISOString() })
    .eq("id", "73ab3561-5850-4680-8486-35773862f348")
    .eq("amount", 43.23)
    .eq("is_deleted", false)
    .select("id");
  console.log(
    "soft-delete Oct 15 Uber Eats:",
    a.error?.message ?? `${a.data?.length} row`
  );
  const b = await s
    .from("transactions")
    .update({
      reimbursement_amount: 140,
      notes: "Hotels.ca (HOTELSCAAO) — Amex Offers $140 credit",
    })
    .eq("id", "37ab0924-6e57-4fac-8a24-f4986ba5fd87")
    .eq("amount", 1785.76)
    .select("id");
  console.log(
    "Hotels.ca Jul 12 reimbursement 140:",
    b.error?.message ?? `${b.data?.length} row`
  );
  const c = await s
    .from("transactions")
    .update({ notes: "Amex Offers $140 reversal after Hotels.ca refund" })
    .eq("id", "8b2b3be6-466e-4fce-ac5a-6329735392eb")
    .eq("amount", 140)
    .select("id");
  console.log(
    "Expedia +140 note:",
    c.error?.message ?? `${c.data?.length} row`
  );
})();
