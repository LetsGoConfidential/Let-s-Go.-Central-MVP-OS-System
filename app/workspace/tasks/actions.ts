"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isOneOf } from "@/lib/validation";
import { taskDeadlineForDate } from "@/lib/tasks/dates.mjs";

const taskStatuses = ["todo", "in_progress", "blocked", "done"] as const;
const priorities = ["low", "medium", "high", "urgent"] as const;

async function writer(organizationId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "workspace.write" });
  if (!allowed) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=forbidden`);
  return { supabase, user };
}

async function taskDeadline(supabase: Awaited<ReturnType<typeof createClient>>, organizationId: string, date: string) {
  if (!date) return null;
  const { data: organization, error } = await supabase.from("organizations").select("timezone").eq("id", organizationId).maybeSingle();
  if (error || !organization) return undefined;
  return taskDeadlineForDate(date, organization.timezone) ?? undefined;
}

export async function createTask(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const projectId = String(formData.get("project_id") ?? "");
  const assigneeId = String(formData.get("assignee_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const priority = String(formData.get("priority") ?? "medium");
  const dueDate = String(formData.get("due_date") ?? "");
  const dateValid = !dueDate || (/^\d{4}-\d{2}-\d{2}$/.test(dueDate) && Number.isFinite(Date.parse(`${dueDate}T00:00:00Z`)) && new Date(`${dueDate}T00:00:00Z`).toISOString().slice(0, 10) === dueDate);
  if (!organizationId || title.length < 2 || title.length > 200 || description.length > 5000 || !isOneOf(priorities, priority) || !dateValid) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  const { supabase, user } = await writer(organizationId);
  const [{ data: project }, { data: assignee }, dueAt] = await Promise.all([
    projectId ? supabase.from("projects").select("client_id").eq("organization_id", organizationId).eq("id", projectId).maybeSingle() : Promise.resolve({ data: null }),
    assigneeId ? supabase.from("org_members").select("user_id").eq("organization_id", organizationId).eq("user_id", assigneeId).eq("status", "active").neq("role", "client").maybeSingle() : Promise.resolve({ data: null }),
    taskDeadline(supabase, organizationId, dueDate),
  ]);
  if ((projectId && !project) || (assigneeId && !assignee) || dueAt === undefined) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  const { error } = await supabase.from("tasks").insert({ organization_id: organizationId, project_id: projectId || null, client_id: project?.client_id ?? null, assignee_id: assigneeId || null, title, description: description || null, priority, due_at: dueAt, created_by: user.id });
  if (error) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=save`);
  revalidatePath("/workspace"); revalidatePath("/workspace/tasks"); revalidatePath("/workspace/projects");
  redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&created=1`);
}

export async function updateTaskStatus(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const taskId = String(formData.get("task_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!organizationId || !taskId || !isOneOf(taskStatuses, status)) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: canWrite }, { data: canUpdateOwn }] = await Promise.all([
    supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "workspace.write" }),
    supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "tasks.self.update" }),
  ]);
  if (!canWrite && !canUpdateOwn) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=forbidden`);
  const { error } = canWrite
    ? await supabase.from("tasks").update({ status, completed_at: status === "done" ? new Date().toISOString() : null }).eq("organization_id", organizationId).eq("id", taskId)
    : await supabase.rpc("set_assigned_task_status", { target_org: organizationId, target_task: taskId, new_status: status });
  if (error) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=save`);
  revalidatePath("/workspace"); revalidatePath("/workspace/tasks");
  redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&updated=1`);
}

export async function assignTask(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const taskId = String(formData.get("task_id") ?? "");
  const assigneeId = String(formData.get("assignee_id") ?? "");
  if (!organizationId || !taskId) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  const { supabase } = await writer(organizationId);
  const { error } = await supabase.from("tasks").update({ assignee_id: assigneeId || null }).eq("organization_id", organizationId).eq("id", taskId);
  if (error) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=assignee`);
  revalidatePath("/workspace"); revalidatePath("/workspace/tasks"); revalidatePath("/workspace/team");
  redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&assigned=1`);
}

export async function updateTaskAssignmentEmailPreference(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const enabled = formData.get("enabled") === "on";
  if (!organizationId) redirect("/workspace/tasks?error=invalid");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.from("org_members")
    .update({ email_task_assignment_notifications: enabled })
    .eq("organization_id", organizationId)
    .eq("user_id", user.id)
    .eq("status", "active");
  if (error) redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&error=notifications`);
  revalidatePath("/workspace/tasks");
  redirect(`/workspace/tasks?organization=${encodeURIComponent(organizationId)}&preference=updated`);
}

export async function updateTaskDetails(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const taskId = String(formData.get("task_id") ?? "");
  const projectId = String(formData.get("project_id") ?? "");
  const assigneeId = String(formData.get("assignee_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const status = String(formData.get("status") ?? "todo");
  const priority = String(formData.get("priority") ?? "medium");
  const dueDate = String(formData.get("due_date") ?? "");
  const target = `/workspace/tasks/${encodeURIComponent(taskId)}?organization=${encodeURIComponent(organizationId)}`;
  const dateValid = !dueDate || (/^\d{4}-\d{2}-\d{2}$/.test(dueDate) && Number.isFinite(Date.parse(`${dueDate}T00:00:00Z`)) && new Date(`${dueDate}T00:00:00Z`).toISOString().slice(0, 10) === dueDate);
  if (!organizationId || !taskId || title.length < 2 || title.length > 200 || description.length > 5000 || !isOneOf(taskStatuses, status) || !isOneOf(priorities, priority) || !dateValid) redirect(`${target}&error=invalid`);
  const { supabase } = await writer(organizationId);
  const { data: existing } = await supabase.from("tasks").select("status,completed_at").eq("organization_id", organizationId).eq("id", taskId).maybeSingle();
  if (!existing) redirect(`${target}&error=save`);
  const [{ data: project }, { data: assignee }, dueAt] = await Promise.all([
    projectId ? supabase.from("projects").select("id,client_id").eq("organization_id", organizationId).eq("id", projectId).maybeSingle() : Promise.resolve({ data: null }),
    assigneeId ? supabase.from("org_members").select("user_id").eq("organization_id", organizationId).eq("user_id", assigneeId).eq("status", "active").neq("role", "client").maybeSingle() : Promise.resolve({ data: null }),
    taskDeadline(supabase, organizationId, dueDate),
  ]);
  if ((projectId && !project) || (assigneeId && !assignee) || dueAt === undefined) redirect(`${target}&error=invalid`);
  const completedAt = status !== "done" ? null : existing.status === "done" ? existing.completed_at : new Date().toISOString();
  const { error } = await supabase.from("tasks").update({ title, description: description || null, project_id: projectId || null, client_id: project?.client_id ?? null, assignee_id: assigneeId || null, status, priority, due_at: dueAt, completed_at: completedAt }).eq("organization_id", organizationId).eq("id", taskId);
  if (error) redirect(`${target}&error=save`);
  revalidatePath("/workspace"); revalidatePath("/workspace/tasks"); revalidatePath(`/workspace/tasks/${taskId}`);
  redirect(`${target}&updated=1`);
}

export async function addTaskComment(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const taskId = String(formData.get("task_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  const target = `/workspace/tasks/${encodeURIComponent(taskId)}?organization=${encodeURIComponent(organizationId)}`;
  if (!organizationId || !taskId || body.length < 1 || body.length > 4000) redirect(`${target}&error=comment-invalid`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: canWrite }, { data: canUpdateOwn }] = await Promise.all([
    supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "workspace.write" }),
    supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "tasks.self.update" }),
  ]);
  if (!canWrite && !canUpdateOwn) redirect(`${target}&error=forbidden`);
  const { error } = await supabase.from("task_comments").insert({ organization_id: organizationId, task_id: taskId, author_id: user.id, body });
  if (error) redirect(`${target}&error=comment-save`);
  revalidatePath(`/workspace/tasks/${taskId}`); revalidatePath("/workspace/audit");
  redirect(`${target}&commented=1`);
}
