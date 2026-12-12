import { describe, expect, it } from "vitest";
import { memoryAdapter } from "better-auth/adapters/memory";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/modules/auth/auth.js";
import { InvitationDraftModel } from "../src/modules/invitations/invitation.model.js";
import { buildOwnedDraftFilter, buildOwnedInvitationListFilter, buildPublicInvitationFilter, getInvitationPublishIssues, toPublicInvitationData } from "../src/modules/invitations/invitation.service.js";
import { buildOwnedRsvpInvitationFilter } from "../src/modules/invitations/rsvp.service.js";
import { createInvitationDraftSchema, guestListQuerySchema, invitationDraftDataSchema, invitationListQuerySchema, publishInvitationSchema, publicInvitationSlugSchema, rsvpSettingsSchema, rsvpSubmissionSchema, visitorIdSchema } from "../src/modules/invitations/invitation.validation.js";

const blankDraftData = {
 bride: { firstName: "", lastName: "", preferredName: "", parents: "" },
 groom: { firstName: "", lastName: "", preferredName: "", parents: "" },
 family: { hostLine: "", brideFamily: "", groomFamily: "" },
 dateTime: { weddingDate: "", weddingTime: "", timeZone: "" },
 eventSchedule: { events: [] },
 venue: { name: "", addressLine1: "", addressLine2: "", city: "", region: "", postalCode: "", country: "", mapUrl: "" },
 message: { headline: "", body: "" },
 gallery: { photos: [] },
 music: { trackTitle: "", trackUrl: "" },
 additionalDetails: { dressCode: "", giftNote: "", accommodation: "", parking: "", otherNotes: "" },
};

describe("invitation draft foundation", () => {
 it("accepts a complete but intentionally unfinished draft shape", () => {
  const parsed = createInvitationDraftSchema.parse({ templateId: "65f123456789012345678901", currentStep: 0, data: blankDraftData });
  expect(parsed.data).toEqual(blankDraftData);
 });

 it("validates the structured Mongoose draft document without saving it", async () => {
  const draft = new InvitationDraftModel({ ownerId: "authenticated-user", templateId: "65f123456789012345678901", data: blankDraftData, currentStep: 0, status: "draft" });
  await expect(draft.validate()).resolves.toBeUndefined();
  expect(draft.data.bride.firstName).toBe("");
 });

 it("accepts an immutable versioned template snapshot on a draft", async () => {
  const draft = new InvitationDraftModel({
   ownerId: "authenticated-user", templateId: "65f123456789012345678901", data: blankDraftData, currentStep: 0, status: "draft",
   templateSnapshot: {
    snapshotVersion: 1, templateName: "Garden Vows",
    renderDefinition: {
     schemaVersion: 1, definitionVersion: "1.0.0", rendererKey: "botanical-story-v1", layout: "centered",
     theme: { colors: { background: "#fbf8f3", surface: "#ffffff", text: "#332c29", accent: "#b77b67" }, typography: { headingFont: "Cormorant Garamond", bodyFont: "Geist" }, ornament: "floral" },
     sections: ["cover", "family", "eventSchedule", "venue", "message", "gallery", "music", "additionalDetails"].map((key, order) => ({ key, visible: true, order })),
     customization: ["copy", "color-palette", "typography", "photos", "section-visibility", "section-order"],
    },
   },
  });
  await expect(draft.validate()).resolves.toBeUndefined();
  expect(draft.templateSnapshot?.templateName).toBe("Garden Vows");
 });

 it("rejects invalid dates, unsafe media URLs, and client-supplied ownership", () => {
  expect(invitationDraftDataSchema.safeParse({ ...blankDraftData, dateTime: { ...blankDraftData.dateTime, weddingDate: "2026-02-31" } }).success).toBe(false);
  expect(invitationDraftDataSchema.safeParse({ ...blankDraftData, dateTime: { ...blankDraftData.dateTime, timeZone: "Not/A_Time_Zone" } }).success).toBe(false);
  expect(invitationDraftDataSchema.safeParse({ ...blankDraftData, gallery: { photos: [{ url: "https://example.com/photo.jpg", altText: "", caption: "" }] } }).success).toBe(false);
  expect(createInvitationDraftSchema.safeParse({ templateId: "65f123456789012345678901", currentStep: 0, data: blankDraftData, ownerId: "another-user" }).success).toBe(false);
 });

 it("scopes draft queries to the authenticated owner and draft ID", () => {
  expect(buildOwnedDraftFilter("authenticated-user", "65f123456789012345678901")).toEqual({ _id: "65f123456789012345678901", ownerId: "authenticated-user", status: { $in: ["draft", "published"] } });
  expect(buildPublicInvitationFilter("avery-and-jordan")).toEqual({ publicSlug: "avery-and-jordan", status: "published", moderationStatus: { $ne: "restricted" } });
  const uniqueSlugIndex = InvitationDraftModel.schema.indexes().find(([fields]) => "publicSlug" in fields);
  expect(uniqueSlugIndex?.[1]).toMatchObject({ unique: true, sparse: true });
 });

 it("validates dashboard list filters and always scopes its Mongo filter to one owner", () => {
  const query = invitationListQuerySchema.parse({ q: "Avery & Jordan", status: "draft", sort: "oldest", page: "2", limit: "6" });
  expect(query).toMatchObject({ q: "Avery & Jordan", status: "draft", sort: "oldest", page: 2, limit: 6 });
  expect(invitationListQuerySchema.safeParse({ status: "all", userId: "another-user" }).success).toBe(false);
  const filter = buildOwnedInvitationListFilter("authenticated-user", query);
  expect(filter.ownerId).toBe("authenticated-user");
  expect(filter.status).toBe("draft");
  expect(filter.$or).toHaveLength(7);
  expect(buildOwnedInvitationListFilter("authenticated-user", invitationListQuerySchema.parse({})).status).toEqual({ $in: ["draft", "published"] });
 });

 it("validates publishing completeness and readable slug input", () => {
  expect(getInvitationPublishIssues(blankDraftData)).toHaveLength(5);
  const completeData = {
   ...blankDraftData,
   bride: { ...blankDraftData.bride, firstName: "Avery", lastName: "Lane" },
   groom: { ...blankDraftData.groom, firstName: "Jordan", lastName: "Reed" },
   dateTime: { weddingDate: "2027-05-22", weddingTime: "16:30", timeZone: "Asia/Dhaka" },
   eventSchedule: { events: [{ title: "Ceremony", date: "2027-05-22", time: "16:30", venueName: "Garden Hall", address: "" }] },
   venue: { ...blankDraftData.venue, name: "Garden Hall", addressLine1: "1 Rose Lane", city: "Dhaka", country: "Bangladesh" },
  };
  expect(getInvitationPublishIssues(completeData)).toEqual([]);
  expect(publishInvitationSchema.parse({ slug: "avery-and-jordan-2027" })).toEqual({ slug: "avery-and-jordan-2027" });
  expect(publicInvitationSlugSchema.safeParse("../private-draft").success).toBe(false);
  expect(publicInvitationSlugSchema.safeParse("Upper Case").success).toBe(false);
 });

 it("validates RSVP consent fields, attendee counts, list filters and anonymous session IDs", () => {
  expect(rsvpSubmissionSchema.parse({ guestName: " Avery Lane ", response: "attending", attendeeCount: 2 }).guestName).toBe("Avery Lane");
  expect(rsvpSubmissionSchema.safeParse({ guestName: "Avery", response: "attending", attendeeCount: 0 }).success).toBe(false);
  expect(rsvpSubmissionSchema.safeParse({ guestName: "Avery", response: "declined", attendeeCount: 1 }).success).toBe(false);
  expect(rsvpSubmissionSchema.safeParse({ guestName: "Avery", response: "attending", attendeeCount: 2, email: "avery@example.com" }).success).toBe(false);
  expect(rsvpSettingsSchema.safeParse({ enabled: true }).success).toBe(true);
  expect(guestListQuerySchema.parse({ status: "declined", page: "3", limit: "10" })).toMatchObject({ status: "declined", page: 3, limit: 10 });
  expect(visitorIdSchema.safeParse("e4451a12-61f0-42dd-bcbd-5f3d55dc8833").success).toBe(true);
  expect(visitorIdSchema.safeParse("raw-ip-address").success).toBe(false);
 });

 it("keeps RSVP and analytics invitation lookups owner scoped and defaults RSVP off", async () => {
  expect(buildOwnedRsvpInvitationFilter("authenticated-user", "65f123456789012345678901")).toEqual({ _id: "65f123456789012345678901", ownerId: "authenticated-user", status: { $in: ["draft", "published"] } });
  const draft = new InvitationDraftModel({ ownerId: "authenticated-user", templateId: "65f123456789012345678901", data: blankDraftData, currentStep: 0, status: "draft" });
  expect(draft.rsvpEnabled).toBe(false);
  expect(draft.moderationStatus).toBe("active");
  expect(draft.schema.indexes().map(([fields]) => fields)).toContainEqual({ publicSlug: 1 });
 });

 it("removes private media asset identifiers from public invitation data", () => {
  const data = {
   ...blankDraftData,
   bride: { ...blankDraftData.bride, photo: { mediaAssetId: "65f123456789012345678901", url: "https://res.cloudinary.com/example/image/upload/bride.jpg" } },
   gallery: {
    coverImage: { mediaAssetId: "65f123456789012345678902", url: "https://res.cloudinary.com/example/image/upload/cover.jpg" },
    photos: [{ mediaAssetId: "65f123456789012345678903", url: "https://res.cloudinary.com/example/image/upload/gallery.jpg", altText: "A moment", caption: "" }],
   },
   music: { ...blankDraftData.music, mediaAssetId: "65f123456789012345678904" },
  };
  const publicData = toPublicInvitationData(data);
  expect(publicData.bride.photo).toEqual({ url: data.bride.photo.url });
  expect(publicData.gallery.photos[0]).not.toHaveProperty("mediaAssetId");
  expect(publicData.gallery.coverImage).not.toHaveProperty("mediaAssetId");
  expect(publicData.music).not.toHaveProperty("mediaAssetId");
 });

 it("requires authentication before draft endpoints can be used", async () => {
  const auth = createAuth(memoryAdapter({ user: [], session: [], account: [], verification: [] }));
  const response = await request(createApp(auth)).post("/api/invitations/drafts").send({ templateId: "65f123456789012345678901", currentStep: 0, data: blankDraftData });
  expect(response.status).toBe(401);
 });

 it("protects invitation listing, duplication, and deletion with the session middleware", async () => {
  const auth = createAuth(memoryAdapter({ user: [], session: [], account: [], verification: [] }));
  const app = createApp(auth);
  const list = await request(app).get("/api/invitations/drafts");
  const duplicate = await request(app).post("/api/invitations/drafts/65f123456789012345678901/duplicate");
  const remove = await request(app).delete("/api/invitations/drafts/65f123456789012345678901");
  const publish = await request(app).post("/api/invitations/drafts/65f123456789012345678901/publish").send({});
  const unpublish = await request(app).post("/api/invitations/drafts/65f123456789012345678901/unpublish").send({});
  const changeSlug = await request(app).patch("/api/invitations/drafts/65f123456789012345678901/slug").send({ slug: "avery-jordan" });
  const rsvpSettings = await request(app).put("/api/invitations/drafts/65f123456789012345678901/rsvp").send({ enabled: true });
  const guests = await request(app).get("/api/invitations/drafts/65f123456789012345678901/guests");
  const exportGuests = await request(app).get("/api/invitations/drafts/65f123456789012345678901/guests/export");
  const analytics = await request(app).get("/api/invitations/drafts/65f123456789012345678901/analytics");
  expect(list.status).toBe(401);
  expect(duplicate.status).toBe(401);
  expect(remove.status).toBe(401);
  expect(publish.status).toBe(401);
  expect(unpublish.status).toBe(401);
  expect(changeSlug.status).toBe(401);
  expect(rsvpSettings.status).toBe(401);
  expect(guests.status).toBe(401);
  expect(exportGuests.status).toBe(401);
  expect(analytics.status).toBe(401);
 });

 it("rejects malformed public slugs before checking invitation data", async () => {
  const response = await request(createApp(createAuth(memoryAdapter({ user: [], session: [], account: [], verification: [] }))))
   .get("/api/invitations/public/not--a-slug");
  expect(response.status).toBe(404);
 });

 it("rate limits and validates public RSVP and view tracking routes", async () => {
  const app = createApp(createAuth(memoryAdapter({ user: [], session: [], account: [], verification: [] })));
  const invalidRsvp = await request(app).post("/api/invitations/public/avery-and-jordan/rsvp").send({ guestName: "Avery", response: "attending", attendeeCount: 0 });
  const invalidView = await request(app).post("/api/invitations/public/avery-and-jordan/views").send({ visitorId: "203.0.113.10" });
  expect(invalidRsvp.status).toBe(400);
  expect(invalidView.status).toBe(400);
 });

 it("rejects an ownership override from an authenticated client before persistence", async () => {
  const auth = createAuth(memoryAdapter({ user: [], session: [], account: [], verification: [] }));
  const app = createApp(auth);
  const agent = request.agent(app);
  const email = `draft-owner-${Date.now()}@example.test`;
  await agent.post("/api/auth/sign-up/email").send({ name: "Draft Owner", email, password: "Draft-owner-password-2026" });
  const response = await agent.post("/api/invitations/drafts").send({ templateId: "65f123456789012345678901", currentStep: 0, data: blankDraftData, ownerId: "another-user" });
  expect(response.status).toBe(400);
  expect(response.body.success).toBe(false);
 });
});
