"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

function getSafeWorkspaceDestination(value: string) {
  try {
    const url = new URL(value, "http://workspace.local");
    if (url.origin !== "http://workspace.local" || !/^\/workspace(?:\/|$)/.test(url.pathname)) return "/workspace";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/workspace";
  }
}

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const destination = getSafeWorkspaceDestination(String(formData.get("next") ?? ""));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !password || password.length > 128) redirect("/login?error=missing-fields");
  if (!isSupabaseConfigured()) redirect("/login?error=configuration");

  let error: unknown;
  try {
    const supabase = await createClient();
    ({ error } = await supabase.auth.signInWithPassword({ email: email.toLowerCase(), password }));
  } catch {
    redirect("/login?error=auth-unavailable");
  }
  if (error) redirect("/login?error=invalid-credentials");
  redirect(destination);
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) redirect("/login?reset=sent");
  if (!isSupabaseConfigured()) redirect("/login?error=configuration");
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const siteUrl = configuredSiteUrl || (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "");
  let origin = "";
  try {
    const parsedSiteUrl = new URL(siteUrl);
    if ((parsedSiteUrl.protocol === "https:" || parsedSiteUrl.protocol === "http:") && !parsedSiteUrl.username && !parsedSiteUrl.password) {
      origin = parsedSiteUrl.origin;
    }
  } catch {
    // Keep invalid deployment configuration out of the Auth request.
  }
  if (!origin) redirect("/login?error=site-configuration");

  let resetFailed = false;
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`,
    });
    resetFailed = Boolean(error);
  } catch {
    resetFailed = true;
  }
  if (resetFailed) redirect("/login?error=auth-unavailable");
  // Keep the response identical whether or not the email belongs to an account.
  redirect("/login?reset=sent");
}
