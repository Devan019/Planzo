import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { edgeAuthConfig } from "@/lib/auth/edge-config";
import { getAuthRedirectTarget } from "@/lib/auth/route-protection";

const { auth } = NextAuth(edgeAuthConfig);

export const proxy = auth((request) => {
  const isAuthenticated = Boolean(request.auth?.user);
  const redirectTarget = getAuthRedirectTarget(
    request.nextUrl.pathname,
    isAuthenticated,
  );

  if (redirectTarget) {
    return NextResponse.redirect(new URL(redirectTarget, request.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
