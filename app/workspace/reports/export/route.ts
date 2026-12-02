import { createClient } from "@/lib/supabase/server";

function csvCell(value: string | number) {
  const text = String(value);
  const spreadsheetSafe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${spreadsheetSafe.replaceAll('"', '""')}"`;
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response("Authentication required", { status: 401 });
  const url = new URL(request.url);
  const organizationId = url.searchParams.get("organization") ?? "";
  const department = url.searchParams.get("department")?.trim().slice(0, 80) ?? "";
  const requestedDays = Number(url.searchParams.get("days"));
  const days = [30, 90, 365].includes(requestedDays) ? requestedDays : 90;
  const reportEndDate = new Date().toISOString().slice(0, 10);
  const reportStartDateValue = new Date(`${reportEndDate}T12:00:00Z`);
  reportStartDateValue.setUTCDate(reportStartDateValue.getUTCDate() - days);
  const reportStartDate = reportStartDateValue.toISOString().slice(0, 10);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId)) {
    return new Response("Organization is required", { status: 400 });
  }
  const { data: allowed, error: permissionError } = await supabase.rpc("has_org_permission", {
    target_org: organizationId,
    permission_key: "team.performance.manage",
  });
  if (permissionError || !allowed) return new Response("Performance report access is required", { status: 403 });

  let query = supabase.from("employee_kpi_goals")
    .select("member_id,title,target,actual_value,unit,department_snapshot,period_start,period_end")
    .eq("organization_id", organizationId)
    .lte("period_start", reportEndDate)
    .gte("period_end", reportStartDate)
    .order("department_snapshot").order("member_id").order("period_start", { ascending: false });
  if (department && department !== "Unassigned") query = query.eq("department_snapshot", department);
  if (department === "Unassigned") query = query.eq("department_snapshot", "");
  const { data: goals, error } = await query;
  if (error) return new Response("Could not load the department report", { status: 500 });
  const memberIds = [...new Set((goals ?? []).map((goal) => goal.member_id))];
  const { data: profiles } = memberIds.length ? await supabase.from("profiles").select("id,full_name").in("id", memberIds) : { data: [] };
  const names = new Map((profiles ?? []).map((profile) => [profile.id, profile.full_name || "Teammate"]));
  const header = ["Employee", "Department", "KPI", "Target", "Actual", "Progress percent", "Period start", "Period end"];
  const rows = (goals ?? []).map((goal) => [
    names.get(goal.member_id) ?? "Teammate",
    goal.department_snapshot || "Unassigned",
    goal.title,
    goal.target,
    goal.actual_value,
    goal.target > 0 ? Math.min(100, Math.round(Number(goal.actual_value) / Number(goal.target) * 100)) : 0,
    goal.period_start,
    goal.period_end,
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const filename = `central-kpi-report-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
