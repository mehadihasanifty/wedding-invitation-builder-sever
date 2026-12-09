import { describe, expect, it } from "vitest";
import { memoryAdapter } from "better-auth/adapters/memory";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/modules/auth/auth.js";
import { MediaAssetModel } from "../src/modules/media/media.model.js";
import { canRetainLegacyMediaUrls, parseMediaReferences } from "../src/modules/media/media.service.js";
import { getMediaFolder, MEDIA_POLICIES, mediaPurposeSchema, validateMediaFileContent } from "../src/modules/media/media.validation.js";

describe("secure media upload foundations", () => {
 it("defines restricted media formats and byte limits for each purpose", () => {
  expect(MEDIA_POLICIES["gallery-image"]).toMatchObject({ resourceType: "image", allowedFormats: ["jpg", "jpeg", "png", "webp"], maxBytes: 10 * 1024 * 1024 });
  expect(MEDIA_POLICIES["background-audio"]).toMatchObject({ resourceType: "video", allowedFormats: ["mp3", "m4a", "ogg", "wav"], maxBytes: 20 * 1024 * 1024 });
  expect(mediaPurposeSchema.safeParse("image").success).toBe(false);
 });

 it("uses a private owner namespace for Cloudinary storage", () => {
  const folder = getMediaFolder("user-123", "gallery-image");
  expect(folder).toMatch(/^wedding-invitations\/[a-f0-9]{24}\/gallery-image$/);
  expect(folder).not.toContain("user-123");
 });

 it("preserves old URL-only media without allowing new unowned URLs", () => {
  const legacy = { gallery: { photos: [{ url: "https://res.cloudinary.com/example/image/upload/old.webp" }] }, music: { trackUrl: "", trackTitle: "" } };
  expect(canRetainLegacyMediaUrls(legacy)).toBe(false);
  expect(canRetainLegacyMediaUrls(legacy, legacy)).toBe(true);
  expect(canRetainLegacyMediaUrls({ gallery: { photos: [{ url: "https://res.cloudinary.com/example/image/upload/new.webp" }] }, music: { trackUrl: "" } }, legacy)).toBe(false);
 });

 it("tags every invitation reference with its required upload purpose", () => {
  const assetId = "65f123456789012345678901";
  const refs = parseMediaReferences({
   bride: { photo: { mediaAssetId: assetId, url: "https://res.cloudinary.com/example/image/upload/portrait.webp" } },
   groom: { photo: null },
   gallery: { coverImage: null, photos: [{ mediaAssetId: assetId, url: "https://res.cloudinary.com/example/image/upload/portrait.webp" }] },
   music: { trackUrl: "", mediaAssetId: null },
  });
  expect(refs.map((reference) => reference.purpose)).toEqual(["bride-photo", "gallery-image"]);
 });

 it("checks server file size, MIME type, extension, and binary signature", () => {
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  expect(validateMediaFileContent({ originalname: "photo.png", mimetype: "image/png", size: png.length, buffer: png }, "gallery-image")).toBeNull();
  expect(validateMediaFileContent({ originalname: "photo.jpg", mimetype: "image/jpeg", size: png.length, buffer: png }, "gallery-image")).toMatch(/valid/);
  expect(validateMediaFileContent({ originalname: "large.webp", mimetype: "image/webp", size: 11 * 1024 * 1024, buffer: png }, "gallery-image")).toMatch(/smaller than/);
 });

 it("validates persisted media metadata without Cloudinary credentials", async () => {
  const asset = new MediaAssetModel({
   ownerId: "authenticated-user", purpose: "gallery-image", assetId: "cloudinary-asset-id", publicId: "wedding-invitations/user/gallery/asset",
   resourceType: "image", secureUrl: "https://res.cloudinary.com/example/image/upload/asset.webp", format: "webp", bytes: 1024, width: 640, height: 480,
  });
  await expect(asset.validate()).resolves.toBeUndefined();
 });

 it("requires an authenticated session before uploading or deleting media", async () => {
  const auth = createAuth(memoryAdapter({ user: [], session: [], account: [], verification: [] }));
  const app = createApp(auth);
  const upload = await request(app).post("/api/media/upload?purpose=gallery-image");
  const deleteResponse = await request(app).delete("/api/media/65f123456789012345678901");
  expect(upload.status).toBe(401);
  expect(deleteResponse.status).toBe(401);
 });
});
