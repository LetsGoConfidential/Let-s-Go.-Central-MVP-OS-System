"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { findAuthUserByEmail } from "@/lib/supabase/auth-user-lookup.mjs";
import { isOneOf } from "@/lib/validation";

function teamUrl(organizationId: string, result: string) {
  return `/workspace/team?organization=${encodeURIComponent(organizationId)}&${result}=1`;
}

async function authorized(organizationId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "organization.manage" });
  if (!allowed) redirect(teamUrl(organizationId, "forbidden"));
  return { supabase, user };
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function inviteTeamMember(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "member");
  const department = String(formData.get("department") ?? "").trim().replace(/\s+/g, " ");
  const fullName = String(formData.get("full_name") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim().replace(/\s+/g, " ");
  if (!organizationId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || fullName.length > 120 || !["admin", "manager", "member"].includes(role) || department.length < 2 || department.length > 80 || title.length > 120 || (title.length > 0 && title.length < 2)) {
    redirect(teamUrl(organizationId, "invalid"));
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: canManageMembers } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "organization.manage" });
  const { data: canInviteMembers } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "hr.people.invite" });
  if (!canManageMembers && (!canInviteMembers || role !== "member")) redirect(teamUrl(organizationId, "forbidden"));
  if (email === user.email?.toLowerCase()) redirect(teamUrl(organizationId, "self"));
  const admin = adminClient();
  if (!admin) redirect(teamUrl(organizationId, "config"));
  const { data: pending } = await supabase.from("org_invitations").select("id").eq("organization_id", organizationId).eq("email", email).eq("status", "pending").maybeSingle();
  if (pending) redirect(teamUrl(organizationId, "duplicate"));

  const { user: existingUser, error: listError } = await findAuthUserByEmail(
    (pagination) => admin.auth.admin.listUsers(pagination),
    email,
  );
  if (listError) redirect(teamUrl(organizationId, "invite-failed"));
  if (existingUser) {
    const { data: existingMembership } = await supabase.from("org_members").select("status").eq("organization_id", organizationId).eq("user_id", existingUser.id).maybeSingle();
    if (existingMembership) redirect(teamUrl(organizationId, "duplicate"));
    const { error: memberError } = await admin.from("org_members").insert({ organization_id: organizationId, user_id: existingUser.id, role, department, title: title || null, status: "active", joined_at: new Date().toISOString() });
    if (memberError) redirect(teamUrl(organizationId, "invite-failed"));
    await admin.from("audit_logs").insert({ organization_id: organizationId, actor_id: user.id, action: "add_existing_member", entity_type: "org_members", entity_id: existingUser.id, changes: { email, role, status: "active" } });
    revalidatePath("/workspace/team"); revalidatePath("/workspace/tasks");
    redirect(teamUrl(organizationId, "added"));
  }

  const appUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!appUrl) redirect(teamUrl(organizationId, "config"));
  const callback = new URL("/auth/callback", appUrl);
  callback.searchParams.set("next", `/workspace?organization=${organizationId}&accept_invite=1`);
  const { data: invite, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: fullName ? { full_name: fullName } : undefined,
    redirectTo: callback.toString(),
  });
  if (inviteError || !invite.user) redirect(teamUrl(organizationId, "invite-failed"));
  const { error: storeError } = await admin.rpc("store_org_invitation", {
    target_org: organizationId,
    invite_email: email,
    invited_user: invite.user.id,
    assigned_role: role,
    actor_id: user.id,
  });
  if (storeError) redirect(teamUrl(organizationId, "store-failed"));
  const { error: departmentError } = await admin.from("org_members").update({ department, title: title || null }).eq("organization_id", organizationId).eq("user_id", invite.user.id).eq("status", "invited");
  if (departmentError) redirect(teamUrl(organizationId, "store-failed"));
  revalidatePath("/workspace/team");
  redirect(teamUrl(organizationId, "invited"));
}

export async function updateTeamMember(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  const role = String(formData.get("role") ?? "");
  const status = String(formData.get("status") ?? "active");
  if (!organizationId || !userId || !isOneOf(["admin", "manager", "member"] as const, role) || !isOneOf(["active", "suspended"] as const, status)) redirect(teamUrl(organizationId, "invalid"));
  const { supabase } = await authorized(organizationId);
  const { data: updated, error } = await supabase.rpc("manage_org_member", { target_org: organizationId, target_user: userId, new_role: role, new_status: status });
  if (error || !updated) redirect(teamUrl(organizationId, "member-failed"));
  revalidatePath("/workspace/team"); revalidatePath("/workspace/tasks"); revalidatePath("/workspace");
  redirect(teamUrl(organizationId, "member-updated"));
}

export async function updateMemberDepartment(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  const department = String(formData.get("department") ?? "").trim();
  if (!organizationId || !userId || department.length > 80 || (department.length > 0 && department.length < 2)) redirect(teamUrl(organizationId, "invalid"));
  const { supabase } = await authorized(organizationId);
  const { data: updated, error } = await supabase.rpc("set_member_department", { target_org: organizationId, target_user: userId, new_department: department || null });
  if (error || !updated) redirect(teamUrl(organizationId, "member-failed"));
  revalidatePath("/workspace/team"); revalidatePath(`/workspace/team/${userId}`); revalidatePath("/workspace");
  redirect(teamUrl(organizationId, "department-updated"));
}

export async function updateMemberTitle(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  const title = String(formData.get("title") ?? "").trim().replace(/\s+/g, " ");
  if (!organizationId || !userId || title.length > 120 || (title.length > 0 && title.length < 2)) redirect(teamUrl(organizationId, "invalid"));
  const { supabase } = await authorized(organizationId);
  const { data: updated, error } = await supabase.from("org_members").update({ title: title || null })
    .eq("organization_id", organizationId).eq("user_id", userId).neq("role", "owner").neq("status", "invited").select("user_id").maybeSingle();
  if (error || !updated) redirect(teamUrl(organizationId, "member-failed"));
  revalidatePath("/workspace/team"); revalidatePath(`/workspace/team/${userId}`);
  redirect(teamUrl(organizationId, "member-updated"));
}

export async function revokeTeamInvitation(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const invitationId = String(formData.get("invitation_id") ?? "");
  if (!organizationId || !invitationId) redirect(teamUrl(organizationId, "invalid"));
  const { supabase } = await authorized(organizationId);
  const { data: revoked, error } = await supabase.rpc("revoke_org_invitation", { target_org: organizationId, invitation_id: invitationId });
  if (error || !revoked) redirect(teamUrl(organizationId, "member-failed"));
  revalidatePath("/workspace/team");
  redirect(teamUrl(organizationId, "revoked"));
}

export async function saveTeamPerformanceReview(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const memberId = String(formData.get("member_id") ?? "");
  const month = String(formData.get("review_month") ?? "");
  const target = `/workspace/team/${encodeURIComponent(memberId)}?organization=${encodeURIComponent(organizationId)}`;
  const period = /^\d{4}-\d{2}$/.test(month) ? `${month}-01` : "";
  const periodDate = period ? new Date(`${period}T00:00:00Z`) : null;
  const periodValid = Boolean(periodDate && Number.isFinite(periodDate.getTime()) && periodDate.toISOString().slice(0, 10) === period && Number(period.slice(5, 7)) >= 1 && Number(period.slice(5, 7)) <= 12);
  const scores = {
    delivery_score: Number(formData.get("delivery_score")),
    communication_score: Number(formData.get("communication_score")),
    ownership_score: Number(formData.get("ownership_score")),
    client_care_score: Number(formData.get("client_care_score")),
  };
  const highlights = String(formData.get("highlights") ?? "").trim();
  const growthFocus = String(formData.get("growth_focus") ?? "").trim();
  const managerNotes = String(formData.get("manager_notes") ?? "").trim();
  if (!organizationId || !memberId || !periodValid || Object.values(scores).some((score) => !Number.isInteger(score) || score < 1 || score > 5) || highlights.length > 3000 || growthFocus.length > 3000 || managerNotes.length > 3000) redirect(`${target}&error=review-invalid`);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "team.performance.manage" });
  if (!allowed) redirect(`${target}&error=review-forbidden`);
  const { data: member } = await supabase.from("org_members").select("user_id").eq("organization_id", organizationId).eq("user_id", memberId).in("status", ["active", "suspended"]).neq("role", "client").maybeSingle();
  if (!member) redirect(`${target}&error=review-invalid`);

  const { error } = await supabase.from("team_performance_reviews").upsert({
    organization_id: organizationId,
    member_id: memberId,
    updated_by: user.id,
    period_start: period,
    ...scores,
    highlights,
    growth_focus: growthFocus,
    manager_notes: managerNotes,
  }, { onConflict: "organization_id,member_id,period_start" });
  if (error) redirect(`${target}&error=review-save`);
  revalidatePath("/workspace/team"); revalidatePath(`/workspace/team/${memberId}`);
  redirect(`${target}&saved=1`);
}

export async function saveEmployeeKpiGoal(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const memberId = String(formData.get("member_id") ?? "");
  let metricKey = String(formData.get("metric_key") ?? "");
  let title = String(formData.get("title") ?? "").trim();
  const templateId = String(formData.get("organization_template_id") ?? "");
  let unitInput = String(formData.get("unit") ?? "count");
  let definitionSnapshot = String(formData.get("definition") ?? "").trim();
  let sourceSnapshot = String(formData.get("source") ?? "").trim();
  let targetValue = Number(formData.get("target"));
  const periodStart = String(formData.get("period_start") ?? "");
  const periodEnd = String(formData.get("period_end") ?? "");
  const target = `/workspace/team/${encodeURIComponent(memberId)}?organization=${encodeURIComponent(organizationId)}`;
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!organizationId || !memberId || !["tasks_completed", "tasks_on_time", "leads_won", "custom"].includes(metricKey) || title.length < 2 || title.length > 120 || !Number.isFinite(targetValue) || targetValue <= 0 || (metricKey === "tasks_on_time" && targetValue > 100) || (metricKey === "custom" && (!['count', 'percent', 'currency'].includes(unitInput) || (unitInput === "percent" && targetValue > 100) || definitionSnapshot.length < 8 || definitionSnapshot.length > 1000 || sourceSnapshot.length < 2 || sourceSnapshot.length > 200)) || !validDate(periodStart) || !validDate(periodEnd) || periodEnd < periodStart || (templateId && !/^[0-9a-f-]{36}$/i.test(templateId))) redirect(`${target}&error=kpi-invalid`);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "team.performance.manage" });
  if (!allowed) redirect(`${target}&error=kpi-forbidden`);
  const { data: member } = await supabase.from("org_members").select("user_id,department").eq("organization_id", organizationId).eq("user_id", memberId).in("status", ["active", "suspended"]).neq("role", "client").maybeSingle();
  if (!member) redirect(`${target}&error=kpi-invalid`);
  if (templateId) {
    const { data: template, error: templateError } = await supabase.from("organization_kpi_templates").select("department,title,unit,default_target,definition,source").eq("organization_id", organizationId).eq("id", templateId).eq("active", true).maybeSingle();
    if (templateError || !template || template.department.toLowerCase() !== (member.department ?? "").toLowerCase()) redirect(`${target}&error=kpi-invalid`);
    metricKey = "custom";
    title = template.title;
    unitInput = template.unit;
    targetValue = Number(template.default_target);
    definitionSnapshot = template.definition;
    sourceSnapshot = template.source;
  }
  if (metricKey !== "custom") {
    definitionSnapshot = metricKey === "tasks_completed" ? "Count tasks assigned to this employee and completed within the goal period." : metricKey === "tasks_on_time" ? "Share of completed tasks with a due date that were completed by the due date." : "Count leads owned by this employee that reached Won during the goal period.";
    sourceSnapshot = metricKey === "leads_won" ? "Tenant CRM lead records" : "Tenant assigned task records";
  }
  const unit = metricKey === "custom" ? unitInput : metricKey === "tasks_on_time" ? "percent" : "count";
  let departmentSnapshot = member.department ?? "";
  if (metricKey === "custom") {
    const { data: existingGoal, error: existingGoalError } = await supabase.from("employee_kpi_goals").select("department_snapshot").eq("organization_id", organizationId).eq("member_id", memberId).eq("metric_key", "custom").eq("title", title).eq("period_start", periodStart).maybeSingle();
    if (existingGoalError) redirect(`${target}&error=kpi-save`);
    if (existingGoal) departmentSnapshot = existingGoal.department_snapshot;
  }
  const goal = {
    organization_id: organizationId, member_id: memberId,
    metric_key: metricKey as "tasks_completed" | "tasks_on_time" | "leads_won" | "custom",
    title, target: targetValue,
    unit: unit as "count" | "percent" | "currency",
    definition_snapshot: definitionSnapshot,
    source_snapshot: sourceSnapshot,
    department_snapshot: departmentSnapshot,
    period_start: periodStart, period_end: periodEnd,
    updated_by: user.id,
  };
  const { error } = metricKey === "custom"
    ? await supabase.from("employee_kpi_goals").upsert(goal, { onConflict: "organization_id,member_id,metric_key,title,period_start" })
    : await supabase.from("employee_kpi_goals").upsert(goal, { onConflict: "organization_id,member_id,metric_key,period_start" });
  if (error) redirect(`${target}&error=kpi-save`);
  revalidatePath("/workspace/team"); revalidatePath(`/workspace/team/${memberId}`);
  redirect(`${target}&kpi_saved=1`);
}

export async function recordEmployeeKpiProgress(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const memberId = String(formData.get("member_id") ?? "");
  const goalId = String(formData.get("goal_id") ?? "");
  const actualValue = Number(formData.get("actual_value"));
  const evidence = String(formData.get("evidence") ?? "").trim();
  const target = `/workspace/team/${encodeURIComponent(memberId)}?organization=${encodeURIComponent(organizationId)}`;
  if (!organizationId || !memberId || !/^[0-9a-f-]{36}$/i.test(goalId) || !Number.isFinite(actualValue) || actualValue < 0 || actualValue > 1000000000 || evidence.length < 8 || evidence.length > 1000) {
    redirect(`${target}&error=kpi-update-invalid`);
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "team.performance.manage" });
  if (!allowed) redirect(`${target}&error=kpi-forbidden`);
  const { data: goal } = await supabase.from("employee_kpi_goals").select("id,unit").eq("organization_id", organizationId).eq("id", goalId).eq("member_id", memberId).eq("metric_key", "custom").maybeSingle();
  if (!goal || (goal.unit === "percent" && actualValue > 100)) redirect(`${target}&error=kpi-update-invalid`);
  const { error } = await supabase.rpc("record_employee_kpi_progress", {
    target_org: organizationId,
    target_goal: goalId,
    new_value: actualValue,
    progress_evidence: evidence,
  });
  if (error) redirect(`${target}&error=kpi-update-save`);
  revalidatePath("/workspace/team");
  revalidatePath(`/workspace/team/${memberId}`);
  redirect(`${target}&kpi_updated=1`);
}

export async function saveOrganizationKpiTemplate(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const templateId = String(formData.get("template_id") ?? "");
  const department = String(formData.get("department") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const definition = String(formData.get("definition") ?? "").trim();
  const source = String(formData.get("source") ?? "").trim();
  const unit = String(formData.get("unit") ?? "count");
  const defaultTarget = Number(formData.get("default_target"));
  const target = `/workspace/team?organization=${encodeURIComponent(organizationId)}#department-kpi-templates`;
  if (!organizationId || (templateId && !/^[0-9a-f-]{36}$/i.test(templateId)) || department.length < 2 || department.length > 80 || title.length < 2 || title.length > 120 || definition.length < 8 || definition.length > 1000 || source.length < 2 || source.length > 200 || !["count", "percent", "currency"].includes(unit) || !Number.isFinite(defaultTarget) || defaultTarget <= 0 || defaultTarget > 1000000000 || (unit === "percent" && defaultTarget > 100)) {
    redirect(`${target}&error=kpi-template-invalid`);
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "team.performance.manage" });
  if (!allowed) redirect(`${target}&error=kpi-template-forbidden`);
  const { data: departmentRows, error: departmentError } = await supabase.from("org_members").select("department").eq("organization_id", organizationId).eq("status", "active").not("department", "is", null);
  if (departmentError) redirect(`${target}&error=kpi-template-save`);
  const canonicalDepartment = departmentRows?.find((row) => row.department?.toLowerCase() === department.toLowerCase())?.department ?? department;
  const values = { department: canonicalDepartment, title, definition, source, unit: unit as "count" | "percent" | "currency", default_target: defaultTarget, updated_by: user.id };
  const result = templateId
    ? await supabase.from("organization_kpi_templates").update(values).eq("organization_id", organizationId).eq("id", templateId).select("id").maybeSingle()
    : await supabase.from("organization_kpi_templates").insert({ organization_id: organizationId, ...values, created_by: user.id }).select("id").maybeSingle();
  if (result.error || !result.data) redirect(`${target}&error=kpi-template-save`);
  revalidatePath("/workspace/team");
  redirect(`${target}&kpi_template_saved=1`);
}

export async function deactivateOrganizationKpiTemplate(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const templateId = String(formData.get("template_id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  const target = `/workspace/team?organization=${encodeURIComponent(organizationId)}#department-kpi-templates`;
  if (!organizationId || !/^[0-9a-f-]{36}$/i.test(templateId)) redirect(`${target}&error=kpi-template-invalid`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "team.performance.manage" });
  if (!allowed) redirect(`${target}&error=kpi-template-forbidden`);
  const { data, error } = await supabase.from("organization_kpi_templates").update({ active, updated_by: user.id }).eq("organization_id", organizationId).eq("id", templateId).select("id").maybeSingle();
  if (error || !data) redirect(`${target}&error=kpi-template-save`);
  revalidatePath("/workspace/team");
  redirect(`${target}&kpi_template_saved=1`);
}
