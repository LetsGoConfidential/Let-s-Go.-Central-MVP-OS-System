"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function completeInvitation(formData: FormData) {
  if (!isSupabaseConfigured()) redirect("/login?error=configuration");
  const organizationId = String(formData.get("organization_id") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirm_password") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(organizationId) || password.length < 12 || password.length > 128 || password !== confirmation) {
    redirect(`/auth/complete-invitation?organization=${encodeURIComponent(organizationId)}&error=invalid`);
  }
  let supabase: Awaited<ReturnType<typeof createClient>>;
  let user: { id: string; email?: string } | null = null;
  try {
    supabase = await createClient();
    ({ data: { user } } = await supabase.auth.getUser());
  } catch {
    redirect("/auth/invitation-error");
  }
  if (!user?.email) redirect("/login");
  let membership: { user_id: string } | null = null;
  try {
    ({ data: membership } = await supabase.from("org_members").select("user_id").eq("organization_id", organizationId).eq("user_id", user.id).eq("status", "active").maybeSingle());
  } catch {
    redirect("/auth/invitation-error");
  }
  if (!membership) redirect("/auth/invitation-error");
  let error: unknown;
  try {
    ({ error } = await supabase.auth.updateUser({ password }));
  } catch {
    redirect(`/auth/complete-invitation?organization=${encodeURIComponent(organizationId)}&error=save`);
  }
  if (error) redirect(`/auth/complete-invitation?organization=${encodeURIComponent(organizationId)}&error=save`);
  redirect(`/workspace?organization=${encodeURIComponent(organizationId)}&welcome=1`);
}
