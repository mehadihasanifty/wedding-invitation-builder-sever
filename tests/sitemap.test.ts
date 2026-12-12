import { describe, expect, it } from "vitest";
import { memoryAdapter } from "better-auth/adapters/memory";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/modules/auth/auth.js";
import { sitemapPageQuerySchema } from "../src/shared/sitemap.validation.js";
import { InvitationDraftModel } from "../src/modules/invitations/invitation.model.js";
import { buildPublicInvitationSitemapFilter } from "../src/modules/invitations/invitation.service.js";

describe("public sitemap access", () => {
 const app = createApp(createAuth(memoryAdapter({ user: [], session: [], account: [], verification: [] })));

 it("accepts only a bounded positive integer page", () => {
  expect(sitemapPageQuerySchema.safeParse({}).success).toBe(true);
  expect(sitemapPageQuerySchema.parse({ page: "2" })).toEqual({ page: 2 });
  expect(sitemapPageQuerySchema.safeParse({ page: "0" }).success).toBe(false);
  expect(sitemapPageQuerySchema.safeParse({ page: "1.5" }).success).toBe(false);
  expect(sitemapPageQuerySchema.safeParse({ page: "1", ownerId: "private" }).success).toBe(false);
 });

 it("keeps sitemap endpoints public and rejects invalid pages before database access", async () => {
  const templates = await request(app).get("/api/templates/sitemap?page=0");
  const invitations = await request(app).get("/api/invitations/public/sitemap?page=not-a-number");
  expect(templates.status).toBe(400);
  expect(invitations.status).toBe(400);
  expect(templates.body.success).toBe(false);
  expect(invitations.body.success).toBe(false);
 });

 it("indexes published invitation sitemap queries by publication state and date", () => {
  const index = InvitationDraftModel.schema.indexes().find(([, options]) => options.name === "public_invitation_sitemap");
  expect(index?.[0]).toEqual({ status: 1, publishedAt: -1, _id: -1 });
  expect(buildPublicInvitationSitemapFilter()).toEqual({ status: "published", moderationStatus: { $ne: "restricted" }, publishedAt: { $ne: null }, publicSlug: { $type: "string", $regex: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ } });
 });
});
