import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";
import { parseBearer, readLimitedJson, validateCrmLead } from "@/lib/integrations/crm-intake.mjs";

export const runtime = "nodejs";
const reply = (body: object, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const token = parseBearer(request.headers.get("authorization"));
  if (!token) return reply({ error: "A Supabase user access token is required." }, 401);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return reply({ error: "JSON is required." }, 415);
  let body: unknown;
  try { body = await readLimitedJson(request); } catch { return reply({ error: "Invalid or oversized JSON body." }, 400); }
  const input = validateCrmLead(body, request.headers.get("idempotency-key"));
  if (!input) return reply({ error: "Invalid lead details or Idempotency-Key." }, 400);
  const config = getSupabaseConfig();
  if (!config) return reply({ error: "Integration service is unavailable." }, 503);
  const supabase = createClient<Database>(config.url, config.key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return reply({ error: "Access token is invalid or expired." }, 401);
    const { data, error } = await supabase.rpc("import_crm_lead", input);
    if (error) {
      if (error.code === "42501") return reply({ error: "Sales permission is required for this organization." }, 403);
      if (error.code === "23505") return reply({ error: "Idempotency-Key was used with different data." }, 409);
      if (error.code === "22023") return reply({ error: "Invalid lead details." }, 400);
      return reply({ error: "Lead intake is temporarily unavailable." }, 503);
    }
    return reply({ lead_id: data }, 200);
  } catch { return reply({ error: "Lead intake is temporarily unavailable." }, 503); }
}
