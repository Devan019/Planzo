import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockCatFind,
  mockCatSort,
  mockCatLean,
  mockCatFindOne,
  mockCatFindById,
  mockCatCreate,
  mockCatFindByIdAndDelete,
  mockEventCountDocuments,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockCatFind: vi.fn(),
  mockCatSort: vi.fn(),
  mockCatLean: vi.fn(),
  mockCatFindOne: vi.fn(),
  mockCatFindById: vi.fn(),
  mockCatCreate: vi.fn(),
  mockCatFindByIdAndDelete: vi.fn(),
  mockEventCountDocuments: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event-category", () => ({
  EventCategory: {
    find: mockCatFind,
    findOne: mockCatFindOne,
    findById: mockCatFindById,
    create: mockCatCreate,
    findByIdAndDelete: mockCatFindByIdAndDelete,
  },
}));

vi.mock("@/models/event", () => ({
  Event: {
    countDocuments: mockEventCountDocuments,
  },
}));

import { GET as GET_LIST, POST } from "@/app/api/event-categories/route";
import {
  DELETE,
  GET as GET_ONE,
  PUT,
} from "@/app/api/event-categories/[id]/route";

const CAT_ID = "6758c0010000000000000001";

function createContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe("EventCategory API endpoints", () => {
  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockCatFind.mockReset();
    mockCatSort.mockReset();
    mockCatLean.mockReset();
    mockCatFindOne.mockReset();
    mockCatFindById.mockReset();
    mockCatCreate.mockReset();
    mockCatFindByIdAndDelete.mockReset();
    mockEventCountDocuments.mockReset();

    mockAuth.mockResolvedValue({
      user: {
        id: "admin_001",
        name: "Admin",
        email: "admin@planzo.test",
        role: "admin",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    mockConnectToDatabase.mockResolvedValue({});

    mockCatLean.mockResolvedValue([]);
    mockCatSort.mockReturnValue({ lean: mockCatLean });
    mockCatFind.mockReturnValue({ sort: mockCatSort });
    mockEventCountDocuments.mockResolvedValue(0);
  });

  it("GET /api/event-categories lists categories sorted by name and filters by isActive", async () => {
    mockCatLean.mockResolvedValue([
      {
        _id: { toString: () => CAT_ID },
        name: "Technology",
        description: "Tech talks",
        isActive: true,
      },
    ]);

    const res = await GET_LIST(
      new Request("http://localhost:3000/api/event-categories?isActive=true"),
    );
    const payload = (await res.json()) as {
      categories: Array<{ id: string; name: string; isActive: boolean }>;
    };

    expect(res.status).toBe(200);
    expect(mockCatFind).toHaveBeenCalledWith({ isActive: true });
    expect(mockCatSort).toHaveBeenCalledWith({ name: 1 });
    expect(payload.categories[0]).toEqual({
      id: CAT_ID,
      name: "Technology",
      description: "Tech talks",
      isActive: true,
    });
  });

  it("POST /api/event-categories enforces Admin auth, prevents duplicates (409), and creates category (201)", async () => {
    mockAuth.mockResolvedValueOnce(null);
    const unauth = await POST(
      new Request("http://localhost:3000/api/event-categories", {
        method: "POST",
        body: JSON.stringify({ name: "Music" }),
      }),
    );
    expect(unauth.status).toBe(401);

    mockAuth.mockResolvedValueOnce({
      user: { id: "u1", name: "User", email: "u@test.com", role: "user" },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    const forbidden = await POST(
      new Request("http://localhost:3000/api/event-categories", {
        method: "POST",
        body: JSON.stringify({ name: "Music" }),
      }),
    );
    expect(forbidden.status).toBe(403);

    mockCatFindOne.mockResolvedValueOnce({ _id: CAT_ID, name: "Technology" });
    const duplicate = await POST(
      new Request("http://localhost:3000/api/event-categories", {
        method: "POST",
        body: JSON.stringify({ name: "technology" }),
      }),
    );
    expect(duplicate.status).toBe(409);

    mockCatFindOne.mockResolvedValueOnce(null);
    mockCatCreate.mockResolvedValueOnce({
      _id: { toString: () => CAT_ID },
      name: "Music",
      description: "Concerts and festivals",
      isActive: true,
    });
    const created = await POST(
      new Request("http://localhost:3000/api/event-categories", {
        method: "POST",
        body: JSON.stringify({
          name: "  Music ",
          description: "Concerts and festivals",
        }),
      }),
    );
    const createdPayload = (await created.json()) as {
      category: { id: string; name: string; isActive: boolean };
    };
    expect(created.status).toBe(201);
    expect(createdPayload.category).toMatchObject({
      id: CAT_ID,
      name: "Music",
      isActive: true,
    });
  });

  it("GET/PUT /api/event-categories/:id retrieves, updates, and deactivates categories", async () => {
    mockCatFindById.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValue({
        _id: { toString: () => CAT_ID },
        name: "Technology",
        isActive: true,
      }),
    });
    const getRes = await GET_ONE(
      new Request(`http://localhost:3000/api/event-categories/${CAT_ID}`),
      createContext(CAT_ID),
    );
    expect(getRes.status).toBe(200);

    const storedDoc = {
      _id: { toString: () => CAT_ID },
      name: "Technology",
      description: "Old desc",
      isActive: true,
      save: vi.fn(async function (this: Record<string, unknown>) {
        return this;
      }),
    };
    mockCatFindById.mockResolvedValueOnce(storedDoc);
    mockCatFindOne.mockResolvedValueOnce(null);

    const putRes = await PUT(
      new Request(`http://localhost:3000/api/event-categories/${CAT_ID}`, {
        method: "PUT",
        body: JSON.stringify({ isActive: false, name: "Tech & AI" }),
      }),
      createContext(CAT_ID),
    );
    const putPayload = (await putRes.json()) as {
      category: { name: string; isActive: boolean };
    };
    expect(putRes.status).toBe(200);
    expect(putPayload.category).toMatchObject({
      name: "Tech & AI",
      isActive: false,
    });
  });

  it("DELETE /api/event-categories/:id prevents deleting categories referenced by events (409) and deletes unreferenced ones", async () => {
    const storedDoc = {
      _id: { toString: () => CAT_ID },
      name: "Technology",
      isActive: true,
    };

    mockCatFindById.mockResolvedValueOnce(storedDoc);
    mockEventCountDocuments.mockResolvedValueOnce(2);

    const blockedRes = await DELETE(
      new Request(`http://localhost:3000/api/event-categories/${CAT_ID}`, {
        method: "DELETE",
      }),
      createContext(CAT_ID),
    );
    const blockedPayload = (await blockedRes.json()) as {
      error?: string;
      referencedEventsCount?: number;
    };
    expect(blockedRes.status).toBe(409);
    expect(blockedPayload.error).toMatch(/deactivate/i);
    expect(blockedPayload.referencedEventsCount).toBe(2);
    expect(mockCatFindByIdAndDelete).not.toHaveBeenCalled();

    mockCatFindById.mockResolvedValueOnce(storedDoc);
    mockEventCountDocuments.mockResolvedValueOnce(0);
    mockCatFindByIdAndDelete.mockResolvedValueOnce(storedDoc);

    const deletedRes = await DELETE(
      new Request(`http://localhost:3000/api/event-categories/${CAT_ID}`, {
        method: "DELETE",
      }),
      createContext(CAT_ID),
    );
    expect(deletedRes.status).toBe(200);
  });
});
