import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { EmailOtpType } from "@supabase/supabase-js";

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) return NextResponse.redirect(new URL("/login?error=configuration", request.url));
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const tokenType = url.searchParams.get("type");
  const requestedNext = url.searchParams.get("next") ?? "/workspace";
  const safeNext = requestedNext === "/auth/reset-password" || requestedNext.startsWith("/workspace/") || requestedNext.startsWith("/workspace?") ? requestedNext : "/workspace";
  const supportedToken = Boolean(tokenHash && (tokenType === "invite" || tokenType === "recovery" || tokenType === "email"));
  if (!code && !supportedToken) return NextResponse.redirect(new URL("/login?error=auth-callback", request.url));
  let supabase: Awaited<ReturnType<typeof createClient>>;
  try {
    supabase = await createClient();
  } catch {
    return NextResponse.redirect(new URL("/login?error=configuration", request.url));
  }
  let exchangeError: unknown;
  try {
    if (tokenHash && supportedToken) {
      ({ error: exchangeError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tokenType as EmailOtpType }));
    } else if (code) {
      ({ error: exchangeError } = await supabase.auth.exchangeCodeForSession(code));
    }
  } catch {
    return NextResponse.redirect(new URL("/login?error=auth-callback", request.url));
  }
  if (exchangeError) return NextResponse.redirect(new URL("/login?error=auth-callback", request.url));
  const destination = new URL(safeNext, request.url);
  if (destination.searchParams.get("accept_invite") === "1") {
    const organizationId = destination.searchParams.get("organization");
    if (!organizationId) return NextResponse.redirect(new URL("/auth/invitation-error", request.url));
    try {
      const { data: accepted, error } = await supabase.rpc("accept_org_invitation", { target_org: organizationId });
      if (error || !accepted) return NextResponse.redirect(new URL("/auth/invitation-error", request.url));
    } catch {
      return NextResponse.redirect(new URL("/auth/invitation-error", request.url));
    }
    return NextResponse.redirect(new URL(`/auth/complete-invitation?organization=${encodeURIComponent(organizationId)}`, request.url));
  }
  return NextResponse.redirect(destination);
}
