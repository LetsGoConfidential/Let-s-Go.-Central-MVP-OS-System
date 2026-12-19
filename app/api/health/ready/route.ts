import { authorizedHealthCheck, evaluateReadiness } from "@/lib/health/readiness.mjs";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  if (!authorizedHealthCheck(request.headers.get("authorization"), process.env.HEALTHCHECK_SECRET)) {
    return Response.json({ status: "unauthorized" }, { status: 401, headers });
  }
  const { ready, checks } = await evaluateReadiness(process.env, async () => {
    const { error } = await createAdminClient().from("organizations").select("id").limit(1)
      .abortSignal(AbortSignal.timeout(5000));
    return !error;
  });
  return Response.json({ status: ready ? "ready" : "not-ready", checks }, {
    status: ready ? 200 : 503, headers,
  });
}
