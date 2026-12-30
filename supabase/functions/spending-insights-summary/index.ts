import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");
const MODEL = Deno.env.get("INSIGHTS_MODEL") ?? "claude-sonnet-5-5";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (!ANTHROPIC_API_KEY)
    return json({ error: "ANTHROPIC_API_KEY is not configured" }, 500);

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const system = [
    "You are a blunt, practical personal-finance coach reviewing one person's spending.",
    "Input is JSON: monthly totals (the entry with partial=true is the current, incomplete month: never treat it as a drop), tier and category totals, the top merchants with per-month amounts, and rule-based cut candidates with estimated savings.",
    "Write in Markdown with exactly these sections, in this order: What changed, Big expenses, Cut these first, Quick wins. Section details:",
    "## What changed",
    "2-4 bullets on real month-over-month shifts, naming the merchants or categories that drove them, with amounts. Ignore one-month spikes that are clearly one-off purchases unless they matter.",
    "## Cut these first",
    "A numbered list of 3-5 actions ranked by monthly saving. Each item: the specific merchant or category, what the data shows (amount, count, trend), a concrete action with a number (a cap, a frequency, or cancel), and the estimated monthly saving. Example: **Uber Eats**: 9 orders, $310/mo and rising. Cap at 4 orders/mo, save ~$170/mo.",
    "## Quick wins",
    "1-3 short bullets for recurring or subscription-style charges worth reviewing.",
    "## Big expenses",
    "Placed after 'What changed'. The input has `bigSpend`: `trips` (each with place, month, total, byBucket split into Flights/Lodging/Food/Transport/Shopping/Activities/Connectivity/Other, top merchants, flightBookings count and the user's notes) and `largePurchases` (non-trip purchases of 300+ grouped by merchant, each item with date, amount, the user's notes and tags). For each trip, one bullet: where and when, the total, the split by bucket as amounts and percentages, and what the flights/hotels were for, using notes and merchants. Then for each large merchant group (e.g. Air Canada, furniture, car), say how many purchases, the total, what they were for and where the traveller was going, quoting details from notes and tags. Flag items marked oneOff as already treated as one-offs. The user's `notes` on each transaction are authoritative about what a charge was for: read every note, use it to say what each charge is (e.g. a note saying an Amex Travel charge is a hotel means it is lodging), and when a note says a refund (e.g. Global Blue Tax Refund) relates to a purchase, net them together and say so instead of calling either unexplained. Say plainly when notes or tags do not reveal the purpose instead of guessing. Keep each bullet to 2-3 lines.",
    "The input may include a `notes` array of standing instructions from the user. Treat them as authoritative: follow them over your own inference, and never suggest cutting anything they say to exclude. Where a month-over-month swing is mostly explained by an excluded merchant, say the underlying trend is flat rather than blaming it.",
    "Rules: use only numbers present in the input; never invent merchants or amounts; no generic advice like 'set a budget' or 'track spending'; if the data does not support a suggestion, leave it out. Be concise, and finish every section.",
  ].join("\n");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      // Generous: any reasoning tokens count against this, not just visible text.
      max_tokens: 10000,
      system,
      messages: [{ role: "user", content: JSON.stringify(payload) }],
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error("Anthropic error", res.status, text);
    return json({ error: `Upstream error ${res.status}` }, 502);
  }
  const data = await res.json();
  const summary = (data.content ?? [])
    .filter((b: { type: string }) => b.type === "text")
    .map((b: { text: string }) => b.text)
    .join("\n")
    .trim();
  return json({
    summary,
    stop_reason: data.stop_reason,
    usage: data.usage,
  });
});
