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
  const encodedOrganization = encodeURIComponent(organizationId);
  const attendanceUrl = `/workspace/attendance?organization=${encodedOrganization}`;
  const requestedReturn = String(formData.get("return_to") ?? "");
  const peopleUrl = `/workspace/people?organization=${encodedOrganization}`;
  const returnUrl = requestedReturn === peopleUrl ? peopleUrl : attendanceUrl;
  const url = returnUrl;
  if (!organizationId || !["check_in", "check_out"].includes(actionName)) redirect(`${url}&error=invalid`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("record_attendance", { target_org: organizationId, action_name: actionName });
  if (error) redirect(`${url}&error=attendance`);
  revalidatePath("/workspace/attendance");
  revalidatePath("/workspace/people");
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

export async function saveEmployeeWeeklyShiftSchedule(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const memberId = String(formData.get("member_id") ?? "");
  const effectiveFrom = String(formData.get("effective_from") ?? "");
  let schedule: unknown;
  try {
    schedule = JSON.parse(String(formData.get("weekly_schedule") ?? ""));
  } catch {
    redirect(attendanceUrl(organizationId, "error", "shift-invalid"));
  }
  const url = `/workspace/attendance?organization=${encodeURIComponent(organizationId)}`;
  if (!organizationId || !memberId || !Array.isArray(schedule) || schedule.length !== 7
    || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) {
    redirect(`${url}&error=shift-invalid`);
  }
  const weekdays = new Set<number>();
  const validTime = (value: unknown) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  for (const entry of schedule) {
    if (!entry || typeof entry !== "object" || !("weekday" in entry) || !("working_day" in entry)) {
      redirect(`${url}&error=shift-invalid`);
    }
    const day = entry as { weekday: unknown; working_day: unknown; starts_at?: unknown; ends_at?: unknown; break_minutes?: unknown };
    if (typeof day.weekday !== "number" || !Number.isInteger(day.weekday) || day.weekday < 0 || day.weekday > 6
      || weekdays.has(day.weekday) || typeof day.working_day !== "boolean") {
      redirect(`${url}&error=shift-invalid`);
    }
    weekdays.add(day.weekday);
    if (day.working_day) {
      const start = typeof day.starts_at === "string" ? day.starts_at : "";
      const end = typeof day.ends_at === "string" ? day.ends_at : "";
      if (!validTime(day.starts_at) || !validTime(day.ends_at) || end <= start
        || typeof day.break_minutes !== "number" || !Number.isInteger(day.break_minutes)
        || day.break_minutes < 0 || day.break_minutes > 720
        || day.break_minutes >= (Date.parse(`1970-01-01T${end}:00Z`) - Date.parse(`1970-01-01T${start}:00Z`)) / 60000) {
        redirect(`${url}&error=shift-invalid`);
      }
    }
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("save_employee_weekly_shift_schedule", {
    target_org: organizationId,
    target_member: memberId,
    target_effective_from: effectiveFrom,
    target_schedule: schedule,
  });
  if (error) redirect(`${url}&error=${error.code === "42501" ? "forbidden" : "shift"}`);
  revalidatePath("/workspace/attendance");
  redirect(`${url}&shiftSaved=1`);
}

export async function saveAttendancePolicy(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const lateGraceMinutes = Number(formData.get("late_grace_minutes"));
  const url = `/workspace/attendance?organization=${encodeURIComponent(organizationId)}`;
  if (!organizationId || !Number.isInteger(lateGraceMinutes) || lateGraceMinutes < 0 || lateGraceMinutes > 180) {
    redirect(`${url}&error=policy-invalid`);
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("save_attendance_policy", {
    target_org: organizationId,
    target_late_grace_minutes: lateGraceMinutes,
  });
  if (error) redirect(`${url}&error=${error.code === "42501" ? "forbidden" : "policy"}`);
  revalidatePath("/workspace/attendance");
  redirect(`${url}&policySaved=1`);
}
