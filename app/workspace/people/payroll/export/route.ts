import { createClient } from "@/lib/supabase/server";
import { buildPayrollCsv } from "@/lib/payroll-csv.mjs";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const pageSize = 500;
const maxEntries = 10_000;

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response("Authentication required", { status: 401 });

  const params = new URL(request.url).searchParams;
  const organizationId = params.get("organization") ?? "";
  const runId = params.get("run") ?? "";
  if (!uuidPattern.test(organizationId) || !uuidPattern.test(runId)) {
    return new Response("A valid organization and payroll run are required", { status: 400 });
  }

  const { data: allowed, error: permissionError } = await supabase.rpc("has_org_permission", {
    target_org: organizationId,
    permission_key: "hr.payroll.manage",
  });
  if (permissionError || !allowed) return new Response("Payroll export access is required", { status: 403 });

  const { data: run, error: runError } = await supabase.from("payroll_runs")
    .select("id,organization_id,period_start,period_end,status")
    .eq("organization_id", organizationId)
    .eq("id", runId)
    .maybeSingle();
  if (runError) return new Response("Could not load the payroll run", { status: 500 });
  if (!run || !["approved", "paid"].includes(run.status)) {
    return new Response("Only approved or paid payroll runs can be exported", { status: 404 });
  }

  const entries: Array<{
    member_id: string; currency: string; base_salary: number; monthly_allowance: number;
    bonus_paid: number; other_additions: number; deductions: number; net_pay: number;
  }> = [];
  for (let offset = 0; offset < maxEntries + pageSize; offset += pageSize) {
    const { data: page, error } = await supabase.from("payroll_entries")
      .select("member_id,currency,base_salary,monthly_allowance,bonus_paid,other_additions,deductions,net_pay")
      .eq("organization_id", organizationId)
      .eq("payroll_run_id", runId)
      .order("member_id")
      .range(offset, offset + pageSize - 1);
    if (error) return new Response("Could not load payroll entries", { status: 500 });
    entries.push(...(page ?? []));
    if ((page?.length ?? 0) < pageSize) break;
    if (entries.length > maxEntries) return new Response("Payroll run exceeds the export limit", { status: 413 });
  }

  const { data: canReviewAttendance, error: attendancePermissionError } = await supabase.rpc("has_org_permission", {
    target_org: organizationId,
    permission_key: "hr.attendance.manage",
  });
  if (attendancePermissionError) return new Response("Could not verify attendance export access", { status: 503 });
  const { data: attendanceRows, error: attendanceError } = canReviewAttendance
    ? await supabase.rpc("attendance_month_summary", { target_org: organizationId, target_month: `${run.period_start.slice(0, 7)}-01` })
    : { data: [], error: null };
  if (attendanceError) return new Response("Could not load attendance review data", { status: 503 });
  const attendanceByMember = new Map(((attendanceRows ?? []) as { member_id: string; days_present: number; elapsed_seconds: number }[])
    .map((row) => [row.member_id, row]));

  const names = new Map<string, string>();
  const memberIds = [...new Set(entries.map((entry) => entry.member_id))];
  for (let offset = 0; offset < memberIds.length; offset += pageSize) {
    const ids = memberIds.slice(offset, offset + pageSize);
    const { data: profiles, error } = await supabase.from("profiles").select("id,full_name").in("id", ids);
    if (error) return new Response("Could not load payroll employee names", { status: 500 });
    for (const profile of profiles ?? []) names.set(profile.id, profile.full_name || "Team member");
  }

  const { error: auditError } = await supabase.rpc("log_payroll_export", {
    target_org: organizationId,
    target_run: runId,
  });
  if (auditError) return new Response("Payroll export could not be recorded", { status: 503 });
  const csv = buildPayrollCsv({ run, entries, names, attendanceByMember, includeAttendance: Boolean(canReviewAttendance) });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="central-payroll-${run.period_start}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
