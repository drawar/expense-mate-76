/** Applies supabase/migrations/20261225000000_amex_canada_total_first_nearest.sql to the live DB. */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
const env: Record<string, string> = {};
for (const l of readFileSync(".env", "utf-8").split("\n")) {
  const m = l.match(/^([^=]+)="?([^"]*)"?$/);
  if (m) env[m[1]] = m[2];
}
const s = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
(async () => {
  const { data: cats } = await s
    .from("card_catalog")
    .select("id")
    .eq("issuer", "American Express")
    .eq("region", "CA");
  const { data, error } = await s
    .from("reward_rules")
    .update({
      calculation_method: "total_first",
      points_rounding_strategy: "nearest",
      updated_at: new Date().toISOString(),
    })
    .in(
      "card_catalog_id",
      (cats ?? []).map((c) => c.id)
    )
    .gt("bonus_multiplier", 0)
    .or("calculation_method.eq.standard,calculation_method.is.null")
    .select("id,name");
  console.log(error?.message ?? `updated ${data?.length} rules`);
  data?.forEach((r) => console.log(" -", r.name));
})();
