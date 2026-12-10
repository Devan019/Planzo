import { describe, expect, it } from "vitest";
import {
  getAuthRedirectTarget,
  isGuestOnlyAuthRoute,
  isPublicRoute,
} from "@/lib/auth/route-protection";

describe("route protection rules", () => {
  it("identifies public routes correctly", () => {
    expect(isPublicRoute("/")).toBe(true);
    expect(isPublicRoute("/login")).toBe(true);
    expect(isPublicRoute("/register")).toBe(true);
    expect(isPublicRoute("/dashboard")).toBe(false);
    expect(isPublicRoute("/events/create")).toBe(false);
  });

  it("identifies guest-only auth routes correctly", () => {
    expect(isGuestOnlyAuthRoute("/login")).toBe(true);
    expect(isGuestOnlyAuthRoute("/register")).toBe(true);
    expect(isGuestOnlyAuthRoute("/")).toBe(false);
    expect(isGuestOnlyAuthRoute("/dashboard")).toBe(false);
  });

  it("allows unauthenticated users on public routes", () => {
    expect(getAuthRedirectTarget("/", false)).toBeNull();
    expect(getAuthRedirectTarget("/login", false)).toBeNull();
    expect(getAuthRedirectTarget("/register", false)).toBeNull();
  });

  it("redirects unauthenticated users away from protected routes to /login", () => {
    expect(getAuthRedirectTarget("/dashboard", false)).toBe("/login");
    expect(getAuthRedirectTarget("/dashboard/settings", false)).toBe("/login");
    expect(getAuthRedirectTarget("/events", false)).toBe("/login");
  });

  it("redirects authenticated users away from /login and /register to /dashboard", () => {
    expect(getAuthRedirectTarget("/login", true)).toBe("/dashboard");
    expect(getAuthRedirectTarget("/register", true)).toBe("/dashboard");
  });

  it("allows authenticated users on / and /dashboard", () => {
    expect(getAuthRedirectTarget("/", true)).toBeNull();
    expect(getAuthRedirectTarget("/dashboard", true)).toBeNull();
    expect(getAuthRedirectTarget("/dashboard/profile", true)).toBeNull();
  });
});
