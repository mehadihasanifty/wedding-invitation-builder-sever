import { describe, expect, it } from "vitest";
import request from "supertest";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/modules/auth/auth.js";
import { adminTemplateCreateSchema, adminTemplateUpdateSchema, adminUserQuerySchema, invitationModerationSchema, moderationReasonSchema, templateStatusSchema } from "../src/modules/admin/admin.validation.js";

function makeApp() {
  return createApp(createAuth(memoryAdapter({ user: [], session: [], account: [], verification: [] })));
}

describe("admin controls", () => {
  it("validates bounded admin search, moderation reasons, template changes and status", () => {
    expect(adminUserQuerySchema.parse({ q: " user@example.com ", page: "2", limit: "12" })).toEqual({ q: "user@example.com", page: 2, limit: 12 });
    expect(adminUserQuerySchema.safeParse({ limit: "500" }).success).toBe(false);
    expect(moderationReasonSchema.safeParse({ reason: "Repeated spam" }).success).toBe(true);
    expect(moderationReasonSchema.safeParse({ reason: "no" }).success).toBe(false);
    expect(templateStatusSchema.safeParse({ status: "published" }).success).toBe(true);
    expect(templateStatusSchema.safeParse({ status: "deleted" }).success).toBe(false);
    expect(invitationModerationSchema.safeParse({ status: "restricted", reason: "Reported content" }).success).toBe(true);
    expect(invitationModerationSchema.safeParse({ status: "restricted", reason: "no" }).success).toBe(false);
    expect(invitationModerationSchema.safeParse({ status: "active" }).success).toBe(true);
    expect(adminTemplateUpdateSchema.safeParse({}).success).toBe(false);
    expect(adminTemplateCreateSchema.safeParse({ name: "unsafe" }).success).toBe(false);
  });

  it("requires authentication and the server admin allowlist for every admin endpoint", async () => {
    const app = makeApp();
    const privateRoutes = [
      request(app).get("/api/admin/overview"),
      request(app).get("/api/admin/users"),
      request(app).get("/api/admin/deletion-requests"),
      request(app).get("/api/admin/templates"),
      request(app).post("/api/admin/templates"),
      request(app).patch("/api/admin/templates/65f123456789012345678901"),
      request(app).get("/api/admin/invitations"),
      request(app).patch("/api/admin/invitations/65f123456789012345678901/moderation").send({ status: "restricted", reason: "Reported content" }),
      request(app).get("/api/admin/support/tickets"),
      request(app).patch("/api/admin/support/tickets/65f123456789012345678901").send({ status: "resolved" }),
    ];
    const unauthenticated = await Promise.all(privateRoutes);
    expect(unauthenticated.map((response) => response.status)).toEqual([401, 401, 401, 401, 401, 401, 401, 401, 401, 401]);

    const agent = request.agent(app);
    const registration = await agent.post("/api/auth/sign-up/email").send({ name: "Regular User", email: `regular-${Date.now()}@example.test`, password: "Regular-user-password-2026" });
    expect(registration.status).toBe(200);
    const denied = await Promise.all([
      agent.get("/api/admin/overview"),
      agent.get("/api/admin/users"),
      agent.get("/api/admin/templates"),
      agent.post("/api/admin/templates").send({}),
      agent.patch("/api/admin/templates/65f123456789012345678901").send({ name: "Attempt" }),
      agent.post("/api/admin/users/65f123456789012345678901/ban").send({ reason: "Moderation" }),
      agent.get("/api/admin/invitations"),
      agent.patch("/api/admin/invitations/65f123456789012345678901/moderation").send({ status: "restricted", reason: "Reported content" }),
      agent.get("/api/admin/support/tickets"),
      agent.patch("/api/admin/support/tickets/65f123456789012345678901").send({ status: "resolved" }),
    ]);
    expect(denied.map((response) => response.status)).toEqual([403, 403, 403, 403, 403, 403, 403, 403, 403, 403]);
  });

  it("allows only the trusted admin ID to list users and suspend a regular account", async () => {
    const database = { user: [], session: [], account: [], verification: [] };
    const adapter = memoryAdapter(database);
    const signup = request.agent(createApp(createAuth(adapter)));
    const adminRegistration = await signup.post("/api/auth/sign-up/email").send({ name: "Platform Admin", email: `admin-${Date.now()}@example.test`, password: "Platform-admin-password-2026" });
    expect(adminRegistration.status).toBe(200);
    const adminId = adminRegistration.body.user.id as string;
    const member = await signup.post("/api/auth/sign-up/email").send({ name: "Platform Member", email: `member-${Date.now()}@example.test`, password: "Platform-member-password-2026" });
    expect(member.status).toBe(200);
    const cookies = adminRegistration.headers["set-cookie"] as string[];
    const auth = createAuth(adapter, [adminId]);
    const adminApp = createApp(auth, [adminId]);
    const listed = await request(adminApp).get("/api/admin/users?page=1&limit=10").set("Cookie", cookies);
    expect(listed.status).toBe(200);
    expect(listed.body.data.users).toHaveLength(2);
    const suspended = await request(adminApp).post(`/api/admin/users/${member.body.user.id}/ban`).set("Cookie", cookies).send({ reason: "Test moderation" });
    expect(suspended.status).toBe(200);
    expect(suspended.body.data.banned).toBe(true);
  });

  it("keeps cross-origin credentialed requests limited to the configured frontend origin", async () => {
    const response = await request(makeApp()).options("/api/admin/overview").set("Origin", "https://untrusted.example").set("Access-Control-Request-Method", "GET");
    expect(response.headers["access-control-allow-origin"]).not.toBe("https://untrusted.example");
    const allowed = await request(makeApp()).options("/api/admin/overview").set("Origin", "http://localhost:3000").set("Access-Control-Request-Method", "GET");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");
  });
});
