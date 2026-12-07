// ai-gateway (DEC-05): the only function that holds the model key and talks to the model provider.
// Callers are the project's own edge functions (ai, cortex), authenticated with the service-role key; browsers cannot
// call it. Every request is scanned for personal data on the server before anything is sent. A blocked request is
// logged as a privacy event and nothing leaves the project.
import { createClient } from "npm:@supabase/supabase-js@2";
import { forward } from "../_shared/gateway-core.ts";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MODEL = Deno.env.get("AI_MODEL") ?? "claude-sonnet-5-5";
let AI_KEY: string | null = Deno.env.get("ANTHROPIC_API_KEY") ?? null;

function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  if (!sameSecret(auth, `Bearer ${SB_SERVICE}`)) return json({ error: "forbidden" }, 403);

  const svc = createClient(SB_URL, SB_SERVICE, { auth: { persistSession: false } });
  if (!AI_KEY) { const { data } = await svc.rpc("svc_ai_key"); AI_KEY = (data as string | null) || null; }
  const user = req.headers.get("x-sehat-user");
  const body = await req.json().catch(() => null) as { probe?: boolean; request?: Record<string, unknown> } | null;
  if (!body) return json({ error: "bad_request" }, 400);
  if (body.probe) return json({ configured: !!AI_KEY, model: MODEL });

  const r = await forward(body.request as never, { fetch: (u, i) => fetch(u, i), apiKey: AI_KEY, model: MODEL });
  if (r.kind === "blocked") {
    await svc.rpc("svc_ai_log", { p_user: user, p_action: "privacy.blocked", p_payload: { findings: r.findings, source: req.headers.get("x-sehat-source") } });
    return json({ error: "privacy_blocked", message: "أوقف الخادم الإرسال للذكاء الاصطناعي: العينة تحتوي ما يشبه بيانات شخصية. لم يُرسل شيء.", findings: r.findings }, 422);
  }
  if (r.kind === "not_configured") return json({ error: "ai_not_configured", message: "مفتاح الذكاء الاصطناعي غير مضبوط" }, 503);
  if (r.kind === "error") return json({ error: "provider", status: r.status, body: r.body }, 502);
  return json(r.body);
});
