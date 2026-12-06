import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const appMode = process.env.APP_MODE || "default";

  // APP_MODE=platform serves ONLY /platform/* (and /api/health)
  // Redirect "/" automatically to /platform/login
  if (appMode === "platform") {
    if (pathname === "/") {
      return NextResponse.redirect(new URL("/platform/login", request.url));
    }
    if (!pathname.startsWith("/platform") && !pathname.startsWith("/api/health")) {
      return new NextResponse("Not Found", { status: 404 });
    }
  } else {
    // Default mode (client Dashboard + Storefront) returns 404 for /platform/*
    if (pathname.startsWith("/platform")) {
      return new NextResponse("Not Found", { status: 404 });
    }
  }

  // Allow login pages & public routes through
  if (
    (!pathname.startsWith("/admin") && !pathname.startsWith("/platform")) ||
    pathname.startsWith("/admin/login") ||
    pathname.startsWith("/platform/login")
  ) {
    return NextResponse.next();
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anon) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const loginPath = pathname.startsWith("/platform") ? "/platform/login" : "/admin/login";
    const loginUrl = new URL(loginPath, request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
