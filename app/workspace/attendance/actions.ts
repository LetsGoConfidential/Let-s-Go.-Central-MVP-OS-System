"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function attendanceUrl(org: string, key: string, value = "1") {
  return `/workspace/attendance?organization=${encodeURIComponent(org)}&${key}=${encodeURIComponent(value)}`;
}

export async function recordAttendance(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const actionName = String(formData.get("action_name") ?? "");
  const url = `/workspace/attendance?organization=${encodeURIComponent(organizationId)}`;
  if (!organizationId || !["check_in", "check_out"].includes(actionName)) redirect(`${url}&error=invalid`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("record_attendance", { target_org: organizationId, action_name: actionName });
  if (error) redirect(`${url}&error=attendance`);
  revalidatePath("/workspace/attendance");
  redirect(`${url}&recorded=${actionName}`);
}

export async function requestAttendanceCorrection(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const attendanceId = String(formData.get("attendance_id") ?? "");
  const checkIn = String(formData.get("proposed_check_in") ?? "");
  const checkOut = String(formData.get("proposed_check_out") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const validLocalDateTime = (value: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}:00Z`));
  if (!organizationId || !attendanceId || !validLocalDateTime(checkIn)
    || (checkOut && !validLocalDateTime(checkOut)) || reason.length < 3 || reason.length > 1000
    || (checkOut && checkOut < checkIn)) {
    redirect(attendanceUrl(organizationId, "error", "invalid-correction"));
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("submit_attendance_correction", {
    target_org: organizationId,
    target_attendance: attendanceId,
    target_check_in: checkIn,
    target_check_out: checkOut || null,
    target_reason: reason,
  });
  if (error) redirect(attendanceUrl(organizationId, "error", "correction"));
  revalidatePath("/workspace/attendance");
  redirect(attendanceUrl(organizationId, "correctionSubmitted"));
}

export async function reviewAttendanceCorrection(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const correctionId = String(formData.get("correction_id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!organizationId || !correctionId || !["approved", "rejected"].includes(decision)) {
    redirect(attendanceUrl(organizationId, "error", "invalid-correction"));
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: permitted } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "hr.attendance.manage" });
  if (!permitted) redirect(attendanceUrl(organizationId, "error", "forbidden"));
  const { data: changed, error } = await supabase.rpc("review_attendance_correction", {
    target_org: organizationId,
    correction_id: correctionId,
    decision,
  });
  if (error || !changed) redirect(attendanceUrl(organizationId, "error", "correction-review"));
  revalidatePath("/workspace/attendance");
  redirect(attendanceUrl(organizationId, "correctionReviewed", decision));
}

export async function saveEmployeeShiftSchedule(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const memberId = String(formData.get("member_id") ?? "");
  const weekday = Number(formData.get("weekday"));
  const start = String(formData.get("starts_at") ?? "");
  const end = String(formData.get("ends_at") ?? "");
  const breakMinutes = Number(formData.get("break_minutes"));
  const effectiveFrom = String(formData.get("effective_from") ?? "");
  const url = `/workspace/attendance?organization=${encodeURIComponent(organizationId)}`;
  const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (!organizationId || !memberId || !Number.isInteger(weekday) || weekday < 0 || weekday > 6
    || !validTime(start) || !validTime(end) || end <= start || !Number.isInteger(breakMinutes)
    || breakMinutes < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) {
    redirect(`${url}&error=shift-invalid`);
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("save_employee_shift_schedule", {
    target_org: organizationId,
    target_member: memberId,
    target_weekday: weekday,
    target_start: start,
    target_end: end,
    target_break_minutes: breakMinutes,
    target_effective_from: effectiveFrom,
  });
  if (error) redirect(`${url}&error=${error.code === "42501" ? "forbidden" : "shift"}`);
  revalidatePath("/workspace/attendance");
  redirect(`${url}&shiftSaved=1`);
}
