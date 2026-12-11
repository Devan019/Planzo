import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Prevent real API keys from .env.local from triggering live emails during tests
delete process.env.RESEND_KEY;
delete process.env.RESEND_API_KEY;

afterEach(() => {
  cleanup();
});
