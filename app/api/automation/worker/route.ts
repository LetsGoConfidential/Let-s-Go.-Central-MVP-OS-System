import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatTaskDueAt } from "@/lib/notifications/task-assignment-email.mjs";

export const runtime = "nodejs";

type TaskAssignmentEmail = {
  id: string;
  organization_id: string;
  recipient_email: string;
  task_id: string;
  task_title: string;
  task_due_at: string | null;
  workspace_name: string;
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

function taskUrl(email: TaskAssignmentEmail) {
  try {
    const base = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "");
    const localHttp = base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname);
    if (base.protocol !== "https:" && !localHttp) return null;
    return new URL(`/workspace/tasks/${encodeURIComponent(email.task_id)}?organization=${encodeURIComponent(email.organization_id)}`, base).toString();
  } catch {
    return null;
  }
}

async function processTaskAssignmentEmails(admin: ReturnType<typeof createAdminClient>) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return { skipped: true, claimed: 0, sent: 0, failed: 0 };

  const { data, error } = await admin.rpc("claim_task_assignment_emails", { batch_size: 20 });
  if (error) throw new Error("Could not claim task assignment messages");
  const emails = (data ?? []) as TaskAssignmentEmail[];
  const organizationIds = [...new Set(emails.map((email) => email.organization_id))];
  const { data: organizations } = organizationIds.length
    ? await admin.from("organizations").select("id,timezone").in("id", organizationIds)
    : { data: [] };
  const timezoneByOrganization = new Map((organizations ?? []).map((organization) => [organization.id, organization.timezone]));
  let sent = 0;
  let failed = 0;
  for (const email of emails) {
    let providerId: string | null = null;
    let failureCode: string | null = null;
    try {
      const due = formatTaskDueAt(email.task_due_at, timezoneByOrganization.get(email.organization_id) ?? "UTC");
      const href = taskUrl(email);
      const safeTitle = escapeHtml(email.task_title);
      const safeWorkspace = escapeHtml(email.workspace_name);
      const linkHtml = href ? `<p><a href="${escapeHtml(href)}">Open task</a></p>` : "";
      const linkText = href ? `\nOpen task: ${href}` : "";
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `task-assignment/${email.id}`,
        },
        body: JSON.stringify({
          from,
          to: [email.recipient_email],
          subject: `New task assigned: ${email.task_title.replace(/[\r\n\t]+/g, " ").slice(0, 120)}`,
          text: `A task was assigned to you in ${email.workspace_name}.\n\n${email.task_title}\nDue: ${due}${linkText}`,
          html: `<p>A task was assigned to you in <strong>${safeWorkspace}</strong>.</p><h2>${safeTitle}</h2><p>Due: ${escapeHtml(due)}</p>${linkHtml}`,
        }),
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      });
      if (!response.ok) {
        failureCode = `resend-http-${response.status}`;
      } else {
        const payload = await response.json() as { id?: unknown };
        providerId = typeof payload.id === "string" ? payload.id : null;
        if (!providerId) failureCode = "resend-invalid-response";
      }
    } catch {
      failureCode = "resend-network-error";
    }

    const delivered = providerId !== null && failureCode === null;
    const { error: finishError } = await admin.rpc("finish_task_assignment_email", {
      target_email: email.id,
      provider_success: delivered,
      provider_id: providerId,
      failure_code: failureCode,
    });
    if (finishError) {
      failed += 1;
      continue;
    }
    if (delivered) sent += 1;
    else failed += 1;
  }
  return { skipped: false, claimed: emails.length, sent, failed };
}

function validSecret(request: Request, secret: string) {
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const expectedBytes = Buffer.from(secret);
  const suppliedBytes = Buffer.from(supplied);
  return suppliedBytes.length === expectedBytes.length && timingSafeEqual(suppliedBytes, expectedBytes);
}

export async function POST(request: Request) {
  const secret = process.env.AUTOMATION_WORKER_SECRET;
  if (!secret || secret.length < 32 || !validSecret(request, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("process_automation_jobs", { batch_size: 20 });
    if (error) return NextResponse.json({ error: "Worker failed" }, { status: 500, headers: { "Cache-Control": "no-store" } });
    const { data: accrued, error: accrualError } = await admin.rpc("process_leave_accruals", { batch_size: 500 });
    if (accrualError) return NextResponse.json({ error: "Worker failed" }, { status: 500, headers: { "Cache-Control": "no-store" } });
    const taskEmails = await processTaskAssignmentEmails(admin);
    return NextResponse.json({ processed: data ?? 0, leave_accruals: accrued ?? 0, task_assignment_emails: taskEmails }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Worker is not configured" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
