import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import { getPublicEnv } from "@/lib/env";
import { homeForRole, isStaffRole, type StaffRole } from "@/lib/staff-roles";

// Runs only on staff routes (see matcher). Refreshes the Supabase session
// cookies and routes by role:
//   not signed in          -> /login
//   /admin                 -> owner only (counter goes to /counter)
//   /counter               -> owner or counter
//   /login while signed in -> the role's home page
export async function proxy(request: NextRequest) {
  const env = getPublicEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // getUser() validates the token with the Auth server and refreshes it if needed.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let role: StaffRole | null = null;
  if (user) {
    const { data } = await supabase
      .from("staff")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data && isStaffRole(data.role)) role = data.role;
  }

  const redirectTo = (pathname: string) => {
    const url = request.nextUrl.clone();
    url.pathname = pathname;
    url.search = "";
    const redirect = NextResponse.redirect(url);
    // Keep any refreshed session cookies and their no-cache headers.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    for (const key of ["cache-control", "expires", "pragma"]) {
      const value = response.headers.get(key);
      if (value) redirect.headers.set(key, value);
    }
    return redirect;
  };

  const { pathname } = request.nextUrl;

  if (pathname === "/login") {
    return role ? redirectTo(homeForRole(role)) : response;
  }
  if (!role) return redirectTo("/login");
  if (pathname.startsWith("/admin") && role !== "owner") return redirectTo("/counter");
  return response;
}

// Server Action POSTs (header "next-action") skip the proxy: every counter
// and admin action checks the session itself (getUser()), so checking it here
// too only doubled the wait on every button. Page loads still go through here.
// (Next reads this config statically: keep it literal, no shared variables.)
export const config = {
  matcher: [
    { source: "/login", missing: [{ type: "header", key: "next-action" }] },
    { source: "/counter/:path*", missing: [{ type: "header", key: "next-action" }] },
    { source: "/admin/:path*", missing: [{ type: "header", key: "next-action" }] },
  ],
};
