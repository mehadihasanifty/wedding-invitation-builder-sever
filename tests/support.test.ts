import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/modules/auth/auth.js";
import { buildAdminSupportTicketFilter, buildOwnedSupportTicketFilter } from "../src/modules/support/support-ticket.service.js";
import { adminSupportTicketQuerySchema, authenticatedTicketSchema, publicContactSchema } from "../src/modules/support/support.validation.js";
import { SupportTicketModel } from "../src/modules/support/support-ticket.model.js";

const validContact = { name: "Avery Example", email: "avery@example.test", subject: "Help with my invitation", category: "invitation", message: "I need help changing my published invitation details." };
const makeApp = () => createApp(createAuth(memoryAdapter({ user: [], session: [], account: [], verification: [] })), []);

afterEach(() => vi.restoreAllMocks());

describe("support workflows", () => {
  it("validates contact data and rejects client supplied ownership", () => {
    expect(publicContactSchema.safeParse(validContact).success).toBe(true);
    expect(publicContactSchema.safeParse({ ...validContact, email: "invalid" }).success).toBe(false);
    expect(publicContactSchema.safeParse({ ...validContact, requesterId: "someone-else" }).success).toBe(false);
    expect(authenticatedTicketSchema.safeParse({ subject: "Account help", category: "account", message: "I cannot access my account right now.", requesterId: "someone-else" }).success).toBe(false);
    expect(adminSupportTicketQuerySchema.safeParse({ status: "deleted" }).success).toBe(false);
  });

  it("scopes customer history to the authenticated user and escapes admin search text", () => {
    expect(buildOwnedSupportTicketFilter("user-a")).toEqual({ requesterId: "user-a" });
    const filter = buildAdminSupportTicketFilter(adminSupportTicketQuerySchema.parse({ q: "a+b", status: "open" }));
    expect(filter.status).toBe("open");
    expect(filter.$or?.[0]?.subject).toEqual(/a\+b/i);
  });

  it("accepts a valid public contact request and stores only server-derived ownership", async () => {
    const now = new Date();
    const id = "65f123456789012345678901";
    const create = vi.spyOn(SupportTicketModel, "create").mockResolvedValue({
      _id: { toString: () => id }, ...validContact, email: validContact.email.toLowerCase(), requesterId: null,
      status: "open", adminResponse: null, adminRespondedAt: null, createdAt: now, updatedAt: now,
    } as never);
    const response = await request(makeApp()).post("/api/support/contact").send({ ...validContact, email: "AVERY@example.test" });
    expect(response.status).toBe(201);
    expect(response.body.data.ticketId).toBe(id);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ requesterId: null, email: "avery@example.test", status: "open" }));
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty("requesterId", "client-user");
  });

  it("keeps authenticated and admin workflows protected and rejects invalid public submissions", async () => {
    const app = makeApp();
    const anonymousHistory = await request(app).get("/api/support/tickets");
    const anonymousAdmin = await request(app).get("/api/admin/support/tickets");
    const invalid = await request(app).post("/api/support/contact").send({ ...validContact, email: "invalid" });
    const trap = await request(app).post("/api/support/contact").send({ ...validContact, website: "bot-filled-this" });
    expect(anonymousHistory.status).toBe(401);
    expect(anonymousAdmin.status).toBe(401);
    expect(invalid.status).toBe(400);
    expect(trap.status).toBe(202);
    expect(trap.body.data.ticketId).toBeNull();
  });

  it("rate limits repeated public contact submissions", async () => {
    const app = makeApp();
    const responses = await Promise.all(Array.from({ length: 6 }, () => request(app).post("/api/support/contact").send({ ...validContact, website: "automated-submission" })));
    expect(responses.map((response) => response.status).sort()).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it("declares indexes for private owner history and admin queues", () => {
    const indexes = SupportTicketModel.schema.indexes().map(([, options]) => options.name);
    expect(indexes).toContain("support_tickets_owner_recent");
    expect(indexes).toContain("support_tickets_admin_queue");
  });
});
