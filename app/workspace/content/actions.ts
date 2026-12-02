"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dateAtNineInZoneToIso } from "@/lib/dates";
import { isOneOf } from "@/lib/validation";

const contentStatuses = ["draft", "review", "approved", "scheduled", "published"] as const;
const maximumAssetSize = 50 * 1024 * 1024;
const allowedAssetTypes = new Set([
  "application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/quicktime",
]);

function detailPath(organizationId: string, itemId: string) {
  return `/workspace/content/${encodeURIComponent(itemId)}?organization=${encodeURIComponent(organizationId)}`;
}

async function assetWriter(organizationId: string, itemId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("can_manage_content_assets", { target_org: organizationId, target_item: itemId });
  if (!allowed) redirect(`${detailPath(organizationId, itemId)}&error=asset_forbidden`);
  return { supabase, user };
}

async function writer(organizationId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: allowed } = await supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "workspace.write" });
  if (!allowed) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=forbidden`);
  return { supabase, user };
}

async function activeAssignee(supabase: Awaited<ReturnType<typeof createClient>>, organizationId: string, memberId: string | null) {
  if (!memberId) return true;
  const { data } = await supabase.from("org_members").select("user_id").eq("organization_id", organizationId).eq("user_id", memberId).eq("status", "active").maybeSingle();
  return Boolean(data);
}

export async function createContentItem(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const channel = String(formData.get("channel") ?? "").trim();
  const caption = String(formData.get("caption") ?? "").trim();
  const format = String(formData.get("format") ?? "post");
  const rawOwnerId = formData.get("owner_id");
  let clientId = String(formData.get("client_id") ?? "").trim();
  const projectId = String(formData.get("project_id") ?? "").trim();
  const scheduledDate = String(formData.get("scheduled_date") ?? "").trim();
  if (!organizationId || title.length < 2 || title.length > 200 || channel.length > 80 || caption.length > 5000 || !["post", "story", "video", "email", "article", "other"].includes(format)) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  const { supabase, user } = await writer(organizationId);
  const ownerId = rawOwnerId === null ? user.id : String(rawOwnerId).trim() || null;
  if (!await activeAssignee(supabase, organizationId, ownerId)) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  let scheduleIso: string | null = null;
  if (scheduledDate) {
    const { data: org } = await supabase.from("organizations").select("timezone").eq("id", organizationId).single();
    try { scheduleIso = dateAtNineInZoneToIso(scheduledDate, org?.timezone ?? "Asia/Kolkata"); } catch { redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=invalid`); }
  }
  if (clientId) {
    const { data: client } = await supabase.from("clients").select("id").eq("organization_id", organizationId).eq("id", clientId).maybeSingle();
    if (!client) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  }
  if (projectId) {
    const { data: project } = await supabase.from("projects").select("id,client_id").eq("organization_id", organizationId).eq("id", projectId).maybeSingle();
    if (!project || (clientId && project.client_id && project.client_id !== clientId)) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=invalid`);
    if (!clientId) clientId = project.client_id ?? "";
  }
  const { error } = await supabase.from("content_items").insert({ organization_id: organizationId, title, channel: channel || null, format, caption: caption || null, client_id: clientId || null, project_id: projectId || null, scheduled_at: scheduleIso, status: "draft", owner_id: ownerId });
  if (error) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=save`);
  revalidatePath("/workspace"); revalidatePath("/workspace/content");
  redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&created=1`);
}

export async function assignContentOwner(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const itemId = String(formData.get("item_id") ?? "");
  const ownerId = String(formData.get("owner_id") ?? "").trim() || null;
  if (!organizationId || !itemId) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=assignment`);
  const { supabase } = await writer(organizationId);
  if (!await activeAssignee(supabase, organizationId, ownerId)) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=assignment`);
  const { data: item } = await supabase.from("content_items").select("id").eq("organization_id", organizationId).eq("id", itemId).maybeSingle();
  if (!item) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=assignment`);
  const { error } = await supabase.from("content_items").update({ owner_id: ownerId }).eq("organization_id", organizationId).eq("id", itemId);
  if (error) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=assignment`);
  revalidatePath("/workspace"); revalidatePath("/workspace/content");
  redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&assigned=1`);
}

export async function updateContentStatus(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const itemId = String(formData.get("item_id") ?? "");
  const status = String(formData.get("status") ?? "");
  const scheduledDate = String(formData.get("scheduled_date") ?? "").trim();
  if (!organizationId || !itemId || !isOneOf(contentStatuses, status)) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  const { supabase } = await writer(organizationId);
  const { data: current } = await supabase.from("content_items").select("status,scheduled_at").eq("organization_id", organizationId).eq("id", itemId).maybeSingle();
  const allowedTransitions: Record<string, string[]> = {
    draft: ["review"],
    approved: ["scheduled"],
    scheduled: ["approved", "published"],
  };
  if (!current || !allowedTransitions[current.status]?.includes(status)) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=transition`);
  let scheduleIso: string | null = null;
  if (scheduledDate) {
    const { data: org } = await supabase.from("organizations").select("timezone").eq("id", organizationId).single();
    try { scheduleIso = dateAtNineInZoneToIso(scheduledDate, org?.timezone ?? "Asia/Kolkata"); } catch { redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=invalid`); }
  }
  const nextSchedule = scheduledDate ? scheduleIso : current.scheduled_at;
  if (status === "scheduled" && !nextSchedule) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  const update = { status, published_at: status === "published" ? new Date().toISOString() : null, scheduled_at: nextSchedule };
  const { error } = await supabase.from("content_items").update(update).eq("organization_id", organizationId).eq("id", itemId);
  if (error) redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&error=save`);
  revalidatePath("/workspace"); revalidatePath("/workspace/content");
  redirect(`/workspace/content?organization=${encodeURIComponent(organizationId)}&updated=1`);
}

export async function updateContentItem(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const itemId = String(formData.get("item_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const format = String(formData.get("format") ?? "");
  const channel = String(formData.get("channel") ?? "").trim();
  const caption = String(formData.get("caption") ?? "").trim();
  const rawOwnerId = formData.get("owner_id");
  let clientId = String(formData.get("client_id") ?? "").trim();
  const projectId = String(formData.get("project_id") ?? "").trim();
  const scheduledDate = String(formData.get("scheduled_date") ?? "").trim();
  const target = `/workspace/content/${encodeURIComponent(itemId)}?organization=${encodeURIComponent(organizationId)}`;
  if (!organizationId || !itemId || title.length < 2 || title.length > 200 || channel.length > 80 || caption.length > 5000 || !["post", "story", "video", "email", "article", "other"].includes(format)) redirect(`${target}&error=invalid`);
  const { supabase } = await writer(organizationId);
  const { data: current } = await supabase.from("content_items").select("status,owner_id").eq("organization_id", organizationId).eq("id", itemId).maybeSingle();
  if (!current) redirect(`${target}&error=invalid`);
  const ownerId = rawOwnerId === null ? current.owner_id : String(rawOwnerId).trim() || null;
  if (!await activeAssignee(supabase, organizationId, ownerId)) redirect(`${target}&error=invalid`);
  if (clientId) {
    const { data: client } = await supabase.from("clients").select("id").eq("organization_id", organizationId).eq("id", clientId).maybeSingle();
    if (!client) redirect(`${target}&error=invalid`);
  }
  if (projectId) {
    const { data: project } = await supabase.from("projects").select("id,client_id").eq("organization_id", organizationId).eq("id", projectId).maybeSingle();
    if (!project || (clientId && project.client_id && project.client_id !== clientId)) redirect(`${target}&error=invalid`);
    if (!clientId) clientId = project.client_id ?? "";
  }
  let scheduleIso: string | null = null;
  if (scheduledDate) {
    const { data: org } = await supabase.from("organizations").select("timezone").eq("id", organizationId).single();
    try { scheduleIso = dateAtNineInZoneToIso(scheduledDate, org?.timezone ?? "Asia/Kolkata"); } catch { redirect(`${target}&error=invalid`); }
  }
  if (current.status === "scheduled" && !scheduleIso) redirect(`${target}&error=invalid`);
  const update = {
    title, format, channel: channel || null, caption: caption || null,
    client_id: clientId || null, project_id: projectId || null, owner_id: ownerId,
    scheduled_at: scheduleIso,
  };
  const { error } = await supabase.from("content_items").update(update).eq("organization_id", organizationId).eq("id", itemId);
  if (error) redirect(`${target}&error=save`);
  revalidatePath("/workspace"); revalidatePath("/workspace/content"); revalidatePath(`/workspace/content/${itemId}`);
  redirect(`${target}&updated=1`);
}

export async function updateAssignedContent(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const itemId = String(formData.get("item_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const format = String(formData.get("format") ?? "");
  const channel = String(formData.get("channel") ?? "").trim();
  const caption = String(formData.get("caption") ?? "").trim();
  const submitForReview = formData.get("submit_for_review") === "yes";
  const target = `/workspace/content/${encodeURIComponent(itemId)}?organization=${encodeURIComponent(organizationId)}`;
  if (!organizationId || !itemId || title.length < 2 || title.length > 200 || channel.length > 80 || caption.length > 5000 || !["post", "story", "video", "email", "article", "other"].includes(format)) redirect(`${target}&error=invalid`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("update_assigned_content", {
    target_org: organizationId,
    target_item: itemId,
    new_title: title,
    new_format: format,
    new_channel: channel || null,
    new_caption: caption || null,
    submit_for_review: submitForReview,
  });
  if (error) redirect(`${target}&error=${error.code === "42501" ? "forbidden" : "save"}`);
  revalidatePath("/workspace"); revalidatePath("/workspace/content"); revalidatePath(`/workspace/content/${itemId}`);
  redirect(`${target}&${submitForReview ? "submitted=1" : "updated=1"}`);
}

export async function submitContentReview(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const itemId = String(formData.get("item_id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const feedback = String(formData.get("feedback") ?? "").trim();
  const target = `/workspace/content/${encodeURIComponent(itemId)}?organization=${encodeURIComponent(organizationId)}`;
  if (!organizationId || !itemId || !["comment", "approved", "changes_requested"].includes(decision) || feedback.length > 3000 || (decision !== "approved" && feedback.length < 2)) redirect(`${target}&error=review_invalid`);
  const { supabase } = await writer(organizationId);
  const { error } = await supabase.rpc("submit_content_review", { target_org: organizationId, target_item: itemId, review_decision: decision, review_feedback: feedback });
  if (error) redirect(`${target}&error=review_save`);
  revalidatePath("/workspace"); revalidatePath("/workspace/content"); revalidatePath(`/workspace/content/${itemId}`);
  redirect(`${target}&reviewed=1`);
}

export async function uploadContentAsset(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const itemId = String(formData.get("item_id") ?? "");
  const target = detailPath(organizationId, itemId);
  if (!organizationId || !itemId) redirect(`${target}&error=asset_invalid`);
  const { supabase, user } = await assetWriter(organizationId, itemId);
  const candidate = formData.get("file");
  if (!(candidate instanceof File) || candidate.size <= 0 || candidate.size > maximumAssetSize || !allowedAssetTypes.has(candidate.type)) {
    redirect(`${target}&error=asset_file`);
  }
  const originalFilename = candidate.name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 180) || "asset";
  const safeName = originalFilename.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^\.+/, "").slice(-120) || "asset";
  const storagePath = `${organizationId}/${itemId}/${randomUUID()}-${safeName}`;
  const { data: asset, error: metadataError } = await supabase.from("content_item_assets").insert({
    organization_id: organizationId,
    content_item_id: itemId,
    storage_path: storagePath,
    original_filename: originalFilename,
    mime_type: candidate.type,
    size_bytes: candidate.size,
    uploaded_by: user.id,
  }).select("id").single();
  if (metadataError || !asset) redirect(`${target}&error=asset_save`);
  const { error: storageError } = await supabase.storage.from("content-assets").upload(storagePath, candidate, {
    contentType: candidate.type,
    cacheControl: "3600",
    upsert: false,
  });
  if (storageError) {
    await supabase.from("content_item_assets").delete().eq("organization_id", organizationId).eq("id", asset.id);
    redirect(`${target}&error=asset_upload`);
  }
  revalidatePath("/workspace/content");
  revalidatePath(`/workspace/content/${itemId}`);
  redirect(`${target}&assetUploaded=1`);
}

export async function deleteContentAsset(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "");
  const itemId = String(formData.get("item_id") ?? "");
  const assetId = String(formData.get("asset_id") ?? "");
  const target = detailPath(organizationId, itemId);
  if (!organizationId || !itemId || !assetId) redirect(`${target}&error=asset_invalid`);
  const { supabase } = await assetWriter(organizationId, itemId);
  const { data: asset } = await supabase.from("content_item_assets").select("id,storage_path").eq("organization_id", organizationId).eq("content_item_id", itemId).eq("id", assetId).maybeSingle();
  if (!asset) redirect(`${target}&error=asset_missing`);
  const { error: storageError } = await supabase.storage.from("content-assets").remove([asset.storage_path]);
  if (storageError) redirect(`${target}&error=asset_delete`);
  const { error: metadataError } = await supabase.from("content_item_assets").delete().eq("organization_id", organizationId).eq("content_item_id", itemId).eq("id", assetId);
  if (metadataError) redirect(`${target}&error=asset_delete`);
  revalidatePath("/workspace/content");
  revalidatePath(`/workspace/content/${itemId}`);
  redirect(`${target}&assetDeleted=1`);
}
