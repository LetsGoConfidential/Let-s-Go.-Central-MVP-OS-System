"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function leaveUrl(org: string, state: string) {
  const query = ["requested", "approved", "rejected", "cancelled", "balanceSaved", "accrualSaved", "holidaySaved", "holidayDeactivated"].includes(state)
    ? `${state}=1`
    : `error=${encodeURIComponent(state)}`;
  return `/workspace/leave?organization=${encodeURIComponent(org)}&${query}`;
}

export async function saveOrganizationHoliday(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const date = String(formData.get("holiday_date") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!organizationId || !validDate(date) || title.length < 2 || title.length > 120) redirect(leaveUrl(organizationId, "invalid"));
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: permitted } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "hr.leave.manage" });
  if (!permitted) redirect(leaveUrl(organizationId, "forbidden"));
  const { error } = await supabase.rpc("save_organization_holiday", { target_org: organizationId, target_date: date, target_title: title });
  if (error) redirect(leaveUrl(organizationId, "holiday-failed"));
  revalidatePath("/workspace/leave");
  redirect(leaveUrl(organizationId, "holidaySaved"));
}

export async function deactivateOrganizationHoliday(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const holidayId = String(formData.get("holiday_id") ?? "");
  if (!organizationId || !/^[0-9a-f-]{36}$/i.test(holidayId)) redirect(leaveUrl(organizationId, "invalid"));
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: permitted } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "hr.leave.manage" });
  if (!permitted) redirect(leaveUrl(organizationId, "forbidden"));
  const { data: changed, error } = await supabase.rpc("deactivate_organization_holiday", { target_org: organizationId, holiday_id: holidayId });
  if (error || !changed) redirect(leaveUrl(organizationId, "holiday-failed"));
  revalidatePath("/workspace/leave");
  redirect(leaveUrl(organizationId, "holidayDeactivated"));
}

export async function setLeaveBalance(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const memberId = String(formData.get("member_id") ?? "");
  const year = Number(formData.get("leave_year"));
  const leaveType = String(formData.get("leave_type") ?? "");
  const entitledDays = Number(formData.get("entitled_days"));
  const adjustmentDays = Number(formData.get("adjustment_days") ?? 0);
  const validTypes = ["Annual", "Sick", "Personal", "Unpaid", "Other"];
  const validDays = (value: number) => Number.isFinite(value) && value >= 0 && value <= 366 && Number.isInteger(value * 2);
  if (!organizationId || !memberId || !Number.isInteger(year) || !validTypes.includes(leaveType)
    || !validDays(entitledDays) || !Number.isFinite(adjustmentDays) || adjustmentDays < -366
    || adjustmentDays > 366 || !Number.isInteger(adjustmentDays * 2) || entitledDays + adjustmentDays < 0) {
    redirect(leaveUrl(organizationId, "invalid"));
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: permitted } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "hr.leave.manage" });
  if (!permitted) redirect(leaveUrl(organizationId, "forbidden"));
  const { error } = await supabase.rpc("set_leave_balance", {
    target_org: organizationId,
    target_member: memberId,
    target_year: year,
    target_leave_type: leaveType as "Annual" | "Sick" | "Personal" | "Unpaid" | "Other",
    target_entitled_days: entitledDays,
    target_adjustment_days: adjustmentDays,
  });
  if (error) redirect(leaveUrl(organizationId, "balance-failed"));
  revalidatePath("/workspace/leave");
  redirect(leaveUrl(organizationId, "balanceSaved"));
}

export async function saveLeaveAccrualPolicy(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const year = Number(formData.get("leave_year"));
  const leaveType = String(formData.get("leave_type") ?? "");
  const annualEntitlement = Number(formData.get("annual_entitlement"));
  const frequency = String(formData.get("frequency") ?? "");
  const effectiveFrom = String(formData.get("effective_from") ?? "");
  const active = formData.get("active") === "on";
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!organizationId || !Number.isInteger(year) || !["Annual", "Sick", "Personal"].includes(leaveType)
    || !Number.isFinite(annualEntitlement) || annualEntitlement < 0 || annualEntitlement > 366
    || !Number.isInteger(annualEntitlement * 2) || (active && annualEntitlement === 0)
    || !["monthly", "annual"].includes(frequency) || !validDate(effectiveFrom) || !effectiveFrom.startsWith(`${year}-`)) {
    redirect(leaveUrl(organizationId, "invalid"));
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: permitted } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "hr.leave.manage" });
  if (!permitted) redirect(leaveUrl(organizationId, "forbidden"));
  const { error } = await supabase.rpc("save_leave_accrual_policy", {
    target_org: organizationId,
    target_year: year,
    target_leave_type: leaveType as "Annual" | "Sick" | "Personal",
    target_annual_entitlement: annualEntitlement,
    target_frequency: frequency as "monthly" | "annual",
    target_effective_from: effectiveFrom,
    target_active: active,
  });
  if (error) redirect(leaveUrl(organizationId, error.message.includes("locked after the first accrual") ? "accrual-locked" : "accrual-failed"));
  revalidatePath("/workspace/leave");
  redirect(leaveUrl(organizationId, "accrualSaved"));
}

export async function requestLeave(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const leaveType = String(formData.get("leave_type") ?? "");
  const start = String(formData.get("start_date") ?? "");
  const end = String(formData.get("end_date") ?? "");
  const durationValue = String(formData.get("duration") ?? "full_day");
  const halfDayPartValue = String(formData.get("half_day_part") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!organizationId || !["Annual", "Sick", "Personal", "Unpaid", "Other"].includes(leaveType) || !validDate(start) || !validDate(end) || end < start || !["full_day", "half_day"].includes(durationValue) || (durationValue === "half_day" && (start !== end || !["morning", "afternoon"].includes(halfDayPartValue))) || (durationValue === "full_day" && halfDayPartValue) || reason.length > 2000) redirect(leaveUrl(organizationId, "invalid"));
  const duration = durationValue as "full_day" | "half_day";
  const halfDayPart = duration === "half_day" ? halfDayPartValue as "morning" | "afternoon" : null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.from("leave_requests").insert({ organization_id: organizationId, member_id: user.id, leave_type: leaveType, start_date: start, end_date: end, duration, half_day_part: duration === "half_day" ? halfDayPart : null, reason });
  if (error) redirect(leaveUrl(organizationId, "save-failed"));
  revalidatePath("/workspace/leave");
  redirect(leaveUrl(organizationId, "requested"));
}

export async function cancelLeaveRequest(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const requestId = String(formData.get("request_id") ?? "");
  if (!organizationId || !/^[0-9a-f-]{36}$/i.test(requestId)) redirect(leaveUrl(organizationId, "invalid"));
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: cancelled, error } = await supabase.from("leave_requests")
    .update({ status: "cancelled" })
    .eq("organization_id", organizationId)
    .eq("id", requestId)
    .eq("member_id", user.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error || !cancelled) redirect(leaveUrl(organizationId, "cancel-failed"));
  revalidatePath("/workspace/leave");
  redirect(leaveUrl(organizationId, "cancelled"));
}

export async function reviewLeaveRequest(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const requestId = String(formData.get("request_id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!organizationId || !requestId || !["approved", "rejected"].includes(decision)) redirect(leaveUrl(organizationId, "invalid"));
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: permitted } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "hr.leave.manage" });
  if (!permitted) redirect(leaveUrl(organizationId, "forbidden"));
  const { data: changed, error } = await supabase.rpc("review_leave_request", { target_org: organizationId, request_id: requestId, decision });
  if (error) redirect(leaveUrl(organizationId, error.message.includes("leave balance") || error.message.includes("Leave allocation") ? "balance-insufficient" : "review-failed"));
  if (!changed) redirect(leaveUrl(organizationId, "review-failed"));
  revalidatePath("/workspace/leave");
  redirect(leaveUrl(organizationId, decision));
}
