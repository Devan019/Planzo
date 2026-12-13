const PUBLIC_ROUTES = new Set([
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/architecture-flow.html"
]);
const AUTH_GUEST_ONLY_ROUTES = new Set(["/login", "/register"]);

export function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.has(pathname);
}

export function isGuestOnlyAuthRoute(pathname: string): boolean {
  return AUTH_GUEST_ONLY_ROUTES.has(pathname);
}

/**
 * Resolves whether an incoming page request must be redirected based on auth state.
 * Returns the target pathname (`/login` or `/dashboard`) or `null` to allow the request.
 */
export function getAuthRedirectTarget(
  pathname: string,
  isAuthenticated: boolean,
): "/login" | "/dashboard" | null {
  if (isAuthenticated && isGuestOnlyAuthRoute(pathname)) {
    return "/dashboard";
  }

  if (!isAuthenticated && !isPublicRoute(pathname)) {
    return "/login";
  }

  return null;
}
