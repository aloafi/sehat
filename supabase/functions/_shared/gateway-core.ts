/**
 * Core of the ai-gateway edge function (DEC-05): the only code that sends anything to the model provider.
 * Pure and dependency-injected so it is unit-tested here; supabase/functions/_shared/gateway-core.ts is a byte-identical
 * copy used by the edge function.
 *
 * Every text part of the request (system and messages) is scanned again on the server. If anything looks like personal
 * data, nothing is sent and the caller gets `blocked`.
 */
import { scanText } from "./privacy.ts";

export type ModelRequest = { system?: string; messages: { role: string; content: unknown }[]; [k: string]: unknown };
export type GatewayDeps = {
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
  apiKey: string | null;
  model: string;
};
export type GatewayResult =
  | { kind: "ok"; body: unknown }
  | { kind: "blocked"; findings: string[] }
  | { kind: "not_configured" }
  | { kind: "error"; status: number; body: unknown };

/** All strings the model would read, wherever they sit in the request. */
export function textsOf(req: ModelRequest): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (k !== "input_schema") walk(x);
  };
  walk(req.system);
  walk(req.messages);
  return out;
}

export async function forward(req: ModelRequest, deps: GatewayDeps): Promise<GatewayResult> {
  const findings = [...new Set(textsOf(req).flatMap(scanText))];
  if (findings.length) return { kind: "blocked", findings };
  if (!deps.apiKey) return { kind: "not_configured" };
  const r = await deps.fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": deps.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: deps.model, ...req }),
  });
  const body = await r.json();
  return r.ok ? { kind: "ok", body } : { kind: "error", status: r.status, body };
}
