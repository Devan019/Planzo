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

import {
  clearSentEmailDeduplicationCache,
  sendBookingConfirmationEmails,
  sendWelcomeEmail,
} from "@/lib/email/resend";

describe("Resend email service (unit)", () => {
  const originalApiKey = process.env.RESEND_API_KEY;
  const originalFromEmail = process.env.RESEND_FROM_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    clearSentEmailDeduplicationCache();
    process.env.RESEND_API_KEY = "re_test_mock_key_123";
    process.env.RESEND_FROM_EMAIL = "Planzo <no-reply@planzo.in>";
    mockResendSend.mockResolvedValue({
      data: { id: "email_msg_001" },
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

  describe("sendWelcomeEmail", () => {
    it("sends a personalized welcome email via Resend with recipient, subject, user name, and welcome message", async () => {
      const result = await sendWelcomeEmail({
        name: "Samira Patel",
        email: "  Samira@Example.COM  ",
      });

      expect(result.success).toBe(true);
      expect(mockResendConstructor).toHaveBeenCalledWith(
        "re_test_mock_key_123",
      );
      expect(mockResendSend).toHaveBeenCalledTimes(1);

      const sentPayload = mockResendSend.mock.calls[0]?.[0] as {
        from?: string;
        to?: string | string[];
        subject?: string;
        html?: string;
        text?: string;
      };

      expect(sentPayload.from).toBe("Planzo <no-reply@planzo.in>");
      expect(sentPayload.to).toBe("samira@example.com");
      expect(sentPayload.subject).toMatch(/welcome/i);
      const bodyContent = `${sentPayload.html ?? ""} ${sentPayload.text ?? ""}`;
      expect(bodyContent).toContain("Samira Patel");
      expect(bodyContent).toMatch(/welcome/i);
    });

    it("rejects missing or invalid email addresses without invoking Resend", async () => {
      for (const invalidEmail of ["", "   ", "not-an-email", "samira@"]) {
        const result = await sendWelcomeEmail({
          name: "Samira Patel",
          email: invalidEmail,
        });

        expect(result.success).toBe(false);
        expect(result.error).toMatch(/email/i);
      }

      expect(mockResendSend).not.toHaveBeenCalled();
    });

    it("returns a failure result when Resend returns an error object or throws", async () => {
      mockResendSend.mockResolvedValueOnce({
        data: null,
        error: { message: "Resend rate limit exceeded" },
      });

      const errorObjResult = await sendWelcomeEmail({
        name: "Samira Patel",
        email: "samira@example.com",
      });
      expect(errorObjResult.success).toBe(false);
      expect(errorObjResult.error).toMatch(/rate limit/i);

      mockResendSend.mockRejectedValueOnce(new Error("Network timeout"));
      const rejectedResult = await sendWelcomeEmail({
        name: "Samira Patel",
        email: "samira@example.com",
      });
      expect(rejectedResult.success).toBe(false);
      expect(rejectedResult.error).toMatch(/network timeout/i);
    });
  });

  describe("sendBookingConfirmationEmails", () => {
    const baseBookingEmailInput = {
      bookingId: "6758c0020000000000000001",
      eventName: "India Cloud & AI Summit 2026",
      eventCode: "EVT-2026-CLDAI1",
      eventType: "HYBRID" as const,
      startDate: new Date("2026-12-25T09:00:00.000Z"),
      venueSummary: "Bengaluru Convention Centre, Bengaluru",
      onlineMeetingUrl: "https://meet.planzo.in/cloud-ai",
      totalAmount: 1000,
      currency: "INR",
      tickets: [
        {
          ticketId: "tkt_1",
          ticketCode: "TKT-2026-AAA111",
          attendeeName: "John Doe",
          attendeeEmail: "john@example.com",
          attendeeContactNo: "9876543210",
        },
        {
          ticketId: "tkt_2",
          ticketCode: "TKT-2026-BBB222",
          attendeeName: "Jane Doe",
          attendeeEmail: "jane@example.com",
          attendeeContactNo: "9876543211",
        },
      ],
    };

    it("sends one individual confirmation email per attendee with their matching ticket code, attendee name, booking reference, and event details", async () => {
      mockResendSend
        .mockResolvedValueOnce({ data: { id: "msg_john" }, error: null })
        .mockResolvedValueOnce({ data: { id: "msg_jane" }, error: null });

      const result = await sendBookingConfirmationEmails(baseBookingEmailInput);

      expect(result.sentCount).toBe(2);
      expect(result.failedCount).toBe(0);
      expect(mockResendSend).toHaveBeenCalledTimes(2);

      const firstCall = mockResendSend.mock.calls[0]?.[0] as {
        to?: string;
        subject?: string;
        html?: string;
        text?: string;
      };
      const secondCall = mockResendSend.mock.calls[1]?.[0] as {
        to?: string;
        subject?: string;
        html?: string;
        text?: string;
      };

      expect(firstCall.to).toBe("john@example.com");
      expect(firstCall.subject).toContain("India Cloud & AI Summit 2026");
      const firstBody = `${firstCall.html ?? ""} ${firstCall.text ?? ""}`;
      expect(firstBody).toContain("John Doe");
      expect(firstBody).toContain("TKT-2026-AAA111");
      expect(firstBody).toContain("6758c0020000000000000001");
      expect(firstBody).toContain("India Cloud & AI Summit 2026");
      expect(firstBody).not.toContain("TKT-2026-BBB222");

      expect(secondCall.to).toBe("jane@example.com");
      const secondBody = `${secondCall.html ?? ""} ${secondCall.text ?? ""}`;
      expect(secondBody).toContain("Jane Doe");
      expect(secondBody).toContain("TKT-2026-BBB222");
      expect(secondBody).toContain("6758c0020000000000000001");
      expect(secondBody).not.toContain("TKT-2026-AAA111");
    });

    it("skips invalid or missing attendee emails without throwing and records failure details", async () => {
      const result = await sendBookingConfirmationEmails({
        ...baseBookingEmailInput,
        tickets: [
          {
            ticketId: "tkt_bad",
            ticketCode: "TKT-2026-BAD001",
            attendeeName: "Invalid User",
            attendeeEmail: "not-an-email",
            attendeeContactNo: "9876543210",
          },
          {
            ticketId: "tkt_valid",
            ticketCode: "TKT-2026-OK0001",
            attendeeName: "Valid User",
            attendeeEmail: "valid@example.com",
            attendeeContactNo: "9876543211",
          },
        ],
      });

      expect(mockResendSend).toHaveBeenCalledTimes(1);
      expect(mockResendSend.mock.calls[0]?.[0]).toMatchObject({
        to: "valid@example.com",
      });
      expect(result.sentCount).toBe(1);
      expect(result.failedCount).toBe(1);
    });

    it("reports partial or full Resend API failures without crashing other attendee deliveries", async () => {
      mockResendSend
        .mockResolvedValueOnce({
          data: null,
          error: { message: "Resend SMTP error" },
        })
        .mockResolvedValueOnce({ data: { id: "msg_jane" }, error: null });

      const result = await sendBookingConfirmationEmails(baseBookingEmailInput);

      expect(result.sentCount).toBe(1);
      expect(result.failedCount).toBe(1);
    });

    it("does not send duplicate emails when invoked twice for the same booking/ticket idempotency key", async () => {
      const firstResult = await sendBookingConfirmationEmails(
        baseBookingEmailInput,
      );
      const secondResult = await sendBookingConfirmationEmails(
        baseBookingEmailInput,
      );

      expect(firstResult.sentCount).toBe(2);
      expect(secondResult.sentCount).toBe(0);
      expect(secondResult.skippedDuplicatesCount).toBe(2);
      expect(mockResendSend).toHaveBeenCalledTimes(2);
    });
  });
});
