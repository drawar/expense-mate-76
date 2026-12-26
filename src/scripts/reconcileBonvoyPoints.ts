/** Align older Bonvoy rows with statement points (total = round(amount*2), base = round(amount)). */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
const env: Record<string, string> = {};
for (const l of readFileSync(".env", "utf-8").split("\n")) {
  const m = l.match(/^([^=]+)="?([^"]*)"?$/);
  if (m) env[m[1]] = m[2];
}
const s = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const BONVOY = "1313a61d-cbdd-4af7-a413-b2dced1a35f6";
(async () => {
  const { data } = await s
    .from("transactions")
    .select("id,date,amount,total_points,base_points,bonus_points")
    .eq("payment_method_id", BONVOY)
    .eq("is_deleted", false)
    .gte("date", "2026-08-01")
    .lte("date", "2026-12-02");
  for (const t of data ?? []) {
    const total = Math.round(t.amount * 2),
      base = Math.round(t.amount);
    if (total === t.total_points && base === t.base_points) continue;
    const { error } = await s
      .from("transactions")
      .update({
        total_points: total,
        base_points: base,
        bonus_points: total - base,
      })
      .eq("id", t.id);
    console.log(
      error
        ? error.message
        : `${t.date.slice(0, 10)} ${t.amount}: ${t.total_points} → ${total}`
    );
  }
})();
