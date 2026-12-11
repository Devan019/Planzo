import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockResendSend, mockResendConstructor } = vi.hoisted(() => ({
  mockResendSend: vi.fn(),
  mockResendConstructor: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = {
      send: mockResendSend,
    };

    constructor(apiKey?: string) {
      mockResendConstructor(apiKey);
    }
  },
}));

import { sendPasswordResetEmail } from "@/lib/email/resend";

describe("sendPasswordResetEmail (unit)", () => {
  const originalApiKey = process.env.RESEND_API_KEY;
  const originalFromEmail = process.env.RESEND_FROM_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_API_KEY = "re_test_reset_key_123";
    process.env.RESEND_FROM_EMAIL = "Planzo <no-reply@planzo.in>";
    mockResendSend.mockResolvedValue({
      data: { id: "email_reset_001" },
      error: null,
    });
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = originalApiKey;
    }
    if (originalFromEmail === undefined) {
      delete process.env.RESEND_FROM_EMAIL;
    } else {
      process.env.RESEND_FROM_EMAIL = originalFromEmail;
    }
  });

  it("sends a password reset email via Resend with recipient, reset URL, and expiration notice", async () => {
    const resetUrl = "https://app.planzo.test/reset-password?token=raw-tok-123";
    const result = await sendPasswordResetEmail({
      email: "  Ananya.Rao@Example.COM ",
      name: "Ananya Rao",
      resetUrl,
      expiresInMinutes: 30,
    });

    expect(result.success).toBe(true);
    expect(result.messageId).toBe("email_reset_001");
    expect(mockResendConstructor).toHaveBeenCalledWith("re_test_reset_key_123");
    expect(mockResendSend).toHaveBeenCalledTimes(1);

    const payload = mockResendSend.mock.calls[0]?.[0] as {
      from?: string;
      to?: string;
      subject?: string;
      html?: string;
      text?: string;
    };

    expect(payload.from).toBe("Planzo <no-reply@planzo.in>");
    expect(payload.to).toBe("ananya.rao@example.com");
    expect(payload.subject).toMatch(/reset.*password|password.*reset/i);

    const content = `${payload.html ?? ""} ${payload.text ?? ""}`;
    expect(content).toContain(resetUrl);
    expect(content).toMatch(/expire|valid for|30\s*min/i);
  });

  it("rejects invalid emails or missing reset URLs without invoking Resend", async () => {
    const invalidEmailRes = await sendPasswordResetEmail({
      email: "not-an-email",
      resetUrl: "https://app.planzo.test/reset-password?token=abc",
    });
    expect(invalidEmailRes.success).toBe(false);

    const emptyUrlRes = await sendPasswordResetEmail({
      email: "ananya@example.com",
      resetUrl: "   ",
    });
    expect(emptyUrlRes.success).toBe(false);

    expect(mockResendSend).not.toHaveBeenCalled();
  });

  it("handles Resend API errors and missing API key safely without throwing or leaking secrets", async () => {
    mockResendSend.mockResolvedValueOnce({
      data: null,
      error: { message: "Resend quota exceeded" },
    });
    const apiErrRes = await sendPasswordResetEmail({
      email: "ananya@example.com",
      resetUrl: "https://app.planzo.test/reset-password?token=abc",
    });
    expect(apiErrRes.success).toBe(false);
    expect(apiErrRes.error).toBeDefined();

    mockResendSend.mockRejectedValueOnce(new Error("SMTP connection failed"));
    const rejectedRes = await sendPasswordResetEmail({
      email: "ananya@example.com",
      resetUrl: "https://app.planzo.test/reset-password?token=abc",
    });
    expect(rejectedRes.success).toBe(false);

    delete process.env.RESEND_API_KEY;
    const missingKeyRes = await sendPasswordResetEmail({
      email: "ananya@example.com",
      resetUrl: "https://app.planzo.test/reset-password?token=abc",
    });
    expect(missingKeyRes.success).toBe(false);
  });
});
