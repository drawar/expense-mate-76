/** Tag Hotels.ca/Expedia $140 offer rows amex-offer; set Gold Instacart $133.44 to 267 pts (round(133.44*2)). */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
const env: Record<string, string> = {};
for (const l of readFileSync(".env", "utf-8").split("\n")) {
  const m = l.match(/^([^=]+)="?([^"]*)"?$/);
  if (m) env[m[1]] = m[2];
}
const s = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
(async () => {
  const t = await s
    .from("transactions")
    .update({ tags: "amex-offer" })
    .in("id", [
      "37ab0924-6e57-4fac-8a24-f4986ba5fd87",
      "8b2b3be6-466e-4fce-ac5a-6329735392eb",
    ])
    .select("id");
  console.log("amex-offer tags:", t.error?.message ?? `${t.data?.length} rows`);
  const total = Math.round(133.44 * 2),
    base = Math.round(133.44);
  const g = await s
    .from("transactions")
    .update({
      total_points: total,
      base_points: base,
      bonus_points: total - base,
    })
    .eq("id", "bfc08860-24e7-4316-914b-b506ccdf1fd2")
    .eq("amount", 133.44)
    .select("id");
  console.log(
    `Gold Instacart 133.44 → ${total} pts:`,
    g.error?.message ?? `${g.data?.length} row`
  );
})();
