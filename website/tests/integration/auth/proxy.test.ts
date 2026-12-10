import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

type ProxyCallback = (
  request: NextRequest & { auth: { user?: { id: string } } | null },
) => Response;

vi.mock("next-auth", () => ({
  default: () => ({
    auth: (callback: ProxyCallback) => callback,
  }),
}));

import { config, proxy } from "@/proxy";

function createProxyRequest(
  pathname: string,
  authenticated: boolean,
): NextRequest & { auth: { user?: { id: string } } | null } {
  const request = new NextRequest(`http://localhost:3000${pathname}`);
  return Object.assign(request, {
    auth: authenticated ? { user: { id: "user_1" } } : null,
  });
}

describe("Next.js proxy route protection", () => {
  it("excludes api routes, Next static assets, and image files in matcher", () => {
    expect(config.matcher).toHaveLength(1);
    expect(config.matcher[0]).toContain("api");
    expect(config.matcher[0]).toContain("_next/static");
  });

  it("allows unauthenticated requests to /, /login, and /register", () => {
    for (const path of ["/", "/login", "/register"]) {
      const response = (proxy as unknown as ProxyCallback)(
        createProxyRequest(path, false),
      );
      expect(response.headers.get("location")).toBeNull();
    }
  });

  it("redirects unauthenticated requests on /dashboard and other protected routes to /login", () => {
    for (const path of ["/dashboard", "/dashboard/events", "/profile"]) {
      const response = (proxy as unknown as ProxyCallback)(
        createProxyRequest(path, false),
      );
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(
        "http://localhost:3000/login",
      );
    }
  });

  it("redirects authenticated users from /login and /register to /dashboard", () => {
    for (const path of ["/login", "/register"]) {
      const response = (proxy as unknown as ProxyCallback)(
        createProxyRequest(path, true),
      );
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(
        "http://localhost:3000/dashboard",
      );
    }
  });

  it("allows authenticated users on / and /dashboard", () => {
    for (const path of ["/", "/dashboard"]) {
      const response = (proxy as unknown as ProxyCallback)(
        createProxyRequest(path, true),
      );
      expect(response.headers.get("location")).toBeNull();
    }
  });
});
