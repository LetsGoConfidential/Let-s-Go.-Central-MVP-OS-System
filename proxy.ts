import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!isSupabaseConfigured()) {
    if (request.nextUrl.pathname.startsWith("/workspace")) {
      const destination = request.nextUrl.clone();
      destination.pathname = "/login";
      destination.searchParams.set("error", "configuration");
      destination.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(destination);
    }
    return response;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  let user;
  try {
    ({ data: { user } } = await supabase.auth.getUser());
  } catch {
    if (request.nextUrl.pathname.startsWith("/workspace")) {
      const destination = request.nextUrl.clone();
      destination.pathname = "/login";
      destination.searchParams.set("error", "auth-unavailable");
      destination.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(destination);
    }
    return response;
  }
  if (request.nextUrl.pathname.startsWith("/workspace") && !user) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/login";
    destination.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(destination);
  }
  if (request.nextUrl.pathname === "/login" && user) {
    const requested = request.nextUrl.searchParams.get("next") ?? "/workspace";
    let destination: URL;
    try {
      const candidate = new URL(requested, request.nextUrl.origin);
      destination = candidate.origin === request.nextUrl.origin && /^\/workspace(?:\/|$)/.test(candidate.pathname)
        ? candidate
        : new URL("/workspace", request.nextUrl.origin);
    } catch {
      destination = new URL("/workspace", request.nextUrl.origin);
    }
    return NextResponse.redirect(destination);
  }
  return response;
}

export const config = { matcher: ["/workspace/:path*", "/login"] };
