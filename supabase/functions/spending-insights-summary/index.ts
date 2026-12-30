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

  const system =
    "You are a concise personal-finance coach. You receive aggregated monthly spending " +
    "(no transaction details) and rule-based cut candidates. Write 3-5 short, specific " +
    "bullet points: what changed month to month, and the 2-3 highest-impact things to cut, " +
    "with approximate monthly amounts. Do not invent numbers that are not in the data. " +
    "Plain text, no preamble.";

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 600,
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
  return json({ summary });
});
