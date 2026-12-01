import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function POST(request: Request) {
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createClient();
      await supabase.auth.signOut();
    } catch {
      // Always return the user to the public sign-in page, including during setup outages.
    }
  }
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
