import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockConnectToDatabase,
  mockUserFindOne,
  mockUserCreate,
  mockHashPassword,
  mockResendSend,
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockUserFindOne: vi.fn(),
  mockUserCreate: vi.fn(),
  mockHashPassword: vi.fn(),
  mockResendSend: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/user", () => ({
  User: {
    findOne: mockUserFindOne,
    create: mockUserCreate,
  },
}));

vi.mock("@/lib/auth/password", () => ({
  hashPassword: mockHashPassword,
}));

vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = {
      send: mockResendSend,
    };
  },
}));

import { POST } from "@/app/api/auth/register/route";

function createRegisterRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/register — Resend welcome email integration", () => {
  const originalApiKey = process.env.RESEND_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_API_KEY = "re_test_signup_key";
    mockConnectToDatabase.mockResolvedValue({});
    mockHashPassword.mockResolvedValue("$2b$12$hashedpassword");
    mockUserFindOne.mockResolvedValue(null);
    mockUserCreate.mockResolvedValue({
      _id: { toString: () => "user_welcome_01" },
      name: "Samira Patel",
      email: "samira@example.com",
      passwordHash: "$2b$12$hashedpassword",
      role: "user",
    });
    mockResendSend.mockResolvedValue({
      data: { id: "email_welcome_01" },
      error: null,
    });
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = originalApiKey;
    }
  });

  it("sends a welcome email via Resend containing the user's name on successful signup", async () => {
    const response = await POST(
      createRegisterRequest({
        name: "Samira Patel",
        email: "Samira@Example.COM",
        password: "StrongPassword!2026",
      }),
    );

    expect(response.status).toBe(201);
    expect(mockResendSend).toHaveBeenCalledTimes(1);

    const emailArgs = mockResendSend.mock.calls[0]?.[0] as {
      to?: string;
      subject?: string;
      html?: string;
      text?: string;
    };
    expect(emailArgs.to).toBe("samira@example.com");
    expect(emailArgs.subject).toMatch(/welcome/i);
    const body = `${emailArgs.html ?? ""} ${emailArgs.text ?? ""}`;
    expect(body).toContain("Samira Patel");
    expect(body).toMatch(/welcome/i);
  });

  it("does not send any email when signup fails due to validation, duplicate email (409), or DB error (500)", async () => {
    const invalidRes = await POST(
      createRegisterRequest({
        name: "Samira Patel",
        email: "invalid-email",
        password: "StrongPassword!2026",
      }),
    );
    expect(invalidRes.status).toBe(400);

    mockUserFindOne.mockResolvedValueOnce({
      _id: { toString: () => "existing_1" },
      email: "samira@example.com",
    });
    const conflictRes = await POST(
      createRegisterRequest({
        name: "Samira Patel",
        email: "samira@example.com",
        password: "StrongPassword!2026",
      }),
    );
    expect(conflictRes.status).toBe(409);

    mockUserCreate.mockRejectedValueOnce(new Error("Mongo write timeout"));
    const dbErrorRes = await POST(
      createRegisterRequest({
        name: "Samira Patel",
        email: "samira@example.com",
        password: "StrongPassword!2026",
      }),
    );
    expect(dbErrorRes.status).toBe(500);

    expect(mockResendSend).not.toHaveBeenCalled();
  });

  it("handles Resend API failures gracefully without losing the created user account", async () => {
    mockResendSend.mockRejectedValueOnce(
      new Error("Resend service unavailable"),
    );

    const response = await POST(
      createRegisterRequest({
        name: "Samira Patel",
        email: "samira@example.com",
        password: "StrongPassword!2026",
      }),
    );

    expect(response.status).toBe(201);
    expect(mockResendSend).toHaveBeenCalledTimes(1);
  });
});
