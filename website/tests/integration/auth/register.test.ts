import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockConnectToDatabase,
  mockFindOne,
  mockCreate,
  mockHashPassword,
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockFindOne: vi.fn(),
  mockCreate: vi.fn(),
  mockHashPassword: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/user", () => ({
  User: {
    findOne: mockFindOne,
    create: mockCreate,
  },
}));

vi.mock("@/lib/auth/password", () => ({
  hashPassword: mockHashPassword,
}));

import { POST } from "@/app/api/auth/register/route";

interface RegisterResponseBody {
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    passwordHash?: string;
  };
  error?: string;
  errors?: Record<string, string>;
}

function createJsonRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/register", () => {
  beforeEach(() => {
    mockConnectToDatabase.mockReset();
    mockFindOne.mockReset();
    mockCreate.mockReset();
    mockHashPassword.mockReset();

    mockConnectToDatabase.mockResolvedValue({});
    mockHashPassword.mockResolvedValue("$2b$12$hashedvalue");
  });

  it("registers a new user with hashed password and returns 201 without passwordHash", async () => {
    mockFindOne.mockResolvedValue(null);
    mockCreate.mockResolvedValue({
      _id: { toString: () => "user_001" },
      name: "Samira Patel",
      email: "samira@example.com",
      passwordHash: "$2b$12$hashedvalue",
      role: "user",
    });

    const response = await POST(
      createJsonRequest({
        name: "  Samira Patel  ",
        email: "  Samira@Example.COM ",
        password: "StrongPassword!2026",
        role: "admin",
      }),
    );

    const payload = (await response.json()) as RegisterResponseBody;

    expect(response.status).toBe(201);
    expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
    expect(mockFindOne).toHaveBeenCalledWith({ email: "samira@example.com" });
    expect(mockHashPassword).toHaveBeenCalledWith("StrongPassword!2026");
    expect(mockCreate).toHaveBeenCalledWith({
      name: "Samira Patel",
      email: "samira@example.com",
      passwordHash: "$2b$12$hashedvalue",
      role: "user",
    });
    expect(payload.user).toEqual({
      id: "user_001",
      name: "Samira Patel",
      email: "samira@example.com",
      role: "user",
    });
    expect(payload.user?.passwordHash).toBeUndefined();
  });

  it("returns 409 Conflict when email already exists (case-insensitive)", async () => {
    mockFindOne.mockResolvedValue({
      _id: { toString: () => "existing_id" },
      email: "samira@example.com",
    });

    const response = await POST(
      createJsonRequest({
        name: "Samira Patel",
        email: "SAMIRA@example.com",
        password: "StrongPassword!2026",
      }),
    );

    const payload = (await response.json()) as RegisterResponseBody;

    expect(response.status).toBe(409);
    expect(payload.error).toMatch(/already/i);
    expect(mockHashPassword).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns 409 Conflict on MongoDB duplicate key error (code 11000)", async () => {
    mockFindOne.mockResolvedValue(null);
    const duplicateKeyError = Object.assign(new Error("E11000 duplicate key"), {
      code: 11000,
    });
    mockCreate.mockRejectedValue(duplicateKeyError);

    const response = await POST(
      createJsonRequest({
        name: "Samira Patel",
        email: "samira@example.com",
        password: "StrongPassword!2026",
      }),
    );

    expect(response.status).toBe(409);
  });

  it("returns 400 Bad Request when input validation fails", async () => {
    const response = await POST(
      createJsonRequest({
        name: "",
        email: "invalid-email",
        password: "123",
      }),
    );

    const payload = (await response.json()) as RegisterResponseBody;

    expect(response.status).toBe(400);
    expect(payload.errors).toBeDefined();
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns 400 Bad Request on malformed JSON payload", async () => {
    const malformedRequest = new Request(
      "http://localhost:3000/api/auth/register",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{invalid-json",
      },
    );

    const response = await POST(malformedRequest);

    expect(response.status).toBe(400);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking internal error details when database fails", async () => {
    mockConnectToDatabase.mockRejectedValue(
      new Error("mongodb://user:secret@internal-host:27017 failed"),
    );

    const response = await POST(
      createJsonRequest({
        name: "Samira Patel",
        email: "samira@example.com",
        password: "StrongPassword!2026",
      }),
    );

    const payload = (await response.json()) as RegisterResponseBody;

    expect(response.status).toBe(500);
    expect(payload.error).toBeDefined();
    expect(payload.error).not.toContain("secret");
    expect(payload.error).not.toContain("mongodb://");
  });
});
