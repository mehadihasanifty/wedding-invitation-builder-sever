import { randomUUID } from "node:crypto";
import type { UploadApiResponse } from "cloudinary";
import { Types } from "mongoose";
import { env } from "../../config/env.js";
import { InvitationDraftModel } from "../invitations/invitation.model.js";
import { getCloudinary } from "./cloudinary.js";
import { MediaAssetModel } from "./media.model.js";
import { getMediaFolder, MEDIA_POLICIES, validateMediaFileContent, type MediaPurpose } from "./media.validation.js";

function operationError(message: string, status: number) {
 return Object.assign(new Error(message), { status });
}

export async function uploadMediaForOwner(ownerId: string, purpose: MediaPurpose, file: Express.Multer.File) {
 const validationError = validateMediaFileContent(file, purpose);
 if (validationError) throw operationError(validationError, 400);
 const client = getCloudinary();
 const policy = MEDIA_POLICIES[purpose];
 const publicId = randomUUID();
 const folder = getMediaFolder(ownerId, purpose);
 const resource = await new Promise<UploadApiResponse>((resolve, reject) => {
  const stream = client.uploader.upload_stream({
   resource_type: policy.resourceType,
   folder,
   public_id: publicId,
   overwrite: false,
   allowed_formats: [...policy.allowedFormats],
   unique_filename: false,
  }, (error, result) => {
   if (error) reject(error);
   else if (result) resolve(result);
   else reject(new Error("Cloudinary returned no upload result."));
  });
  stream.end(file.buffer);
 });

 const validUpload = resource.resource_type === policy.resourceType
  && policy.allowedFormats.includes(String(resource.format).toLowerCase())
  && resource.bytes <= policy.maxBytes
  && resource.public_id.startsWith(`${folder}/`)
  && resource.secure_url.startsWith(`https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/`);
 if (!validUpload) {
  await client.uploader.destroy(resource.public_id, { resource_type: policy.resourceType, type: "upload", invalidate: true }).catch(() => undefined);
  throw operationError("Cloudinary returned media that did not match the upload policy.", 422);
 }

 try {
  const saved = await MediaAssetModel.create({
   ownerId,
   purpose,
   assetId: resource.asset_id,
   publicId: resource.public_id,
   resourceType: policy.resourceType,
   secureUrl: resource.secure_url,
   format: String(resource.format).toLowerCase(),
   bytes: resource.bytes,
   ...(typeof resource.width === "number" ? { width: resource.width } : {}),
   ...(typeof resource.height === "number" ? { height: resource.height } : {}),
  });
  return toMediaAssetView(saved.toObject());
 } catch (error) {
  await client.uploader.destroy(resource.public_id, { resource_type: policy.resourceType, type: "upload", invalidate: true }).catch(() => undefined);
  throw error;
 }
}

function toMediaAssetView(asset: { _id: Types.ObjectId; purpose: string; assetId: string; publicId: string; resourceType: string; secureUrl: string; format: string; bytes: number; width?: number | null; height?: number | null }) {
 return {
  id: asset._id.toString(), purpose: asset.purpose, assetId: asset.assetId, publicId: asset.publicId,
  resourceType: asset.resourceType, secureUrl: asset.secureUrl, format: asset.format, bytes: asset.bytes,
  ...(asset.width ? { width: asset.width } : {}), ...(asset.height ? { height: asset.height } : {}),
 };
}

export async function deleteOwnedMedia(ownerId: string, mediaId: string) {
 if (!Types.ObjectId.isValid(mediaId)) return false;
 const asset = await MediaAssetModel.findOne({ _id: mediaId, ownerId });
 if (!asset) return false;
 const client = getCloudinary();
 const result = await client.uploader.destroy(asset.publicId, { resource_type: asset.resourceType, type: "upload", invalidate: true });
 if (result.result !== "ok" && result.result !== "not found") throw operationError("Cloudinary could not delete this asset. Try again.", 502);

 const setFields: Record<string, null | string> = {};
 if (asset.purpose === "bride-photo") setFields["data.bride.photo"] = null;
 if (asset.purpose === "groom-photo") setFields["data.groom.photo"] = null;
 if (asset.purpose === "cover-image") setFields["data.gallery.coverImage"] = null;
 if (asset.purpose === "background-audio") {
  setFields["data.music.mediaAssetId"] = null;
  setFields["data.music.trackUrl"] = "";
 }
 const update: { $set?: Record<string, null | string>; $pull?: Record<string, { mediaAssetId: string }> } = {};
 if (Object.keys(setFields).length) update.$set = setFields;
 if (asset.purpose === "gallery-image") update.$pull = { "data.gallery.photos": { mediaAssetId: mediaId } };
 if (Object.keys(update).length) await InvitationDraftModel.updateMany({ ownerId }, update);
 await MediaAssetModel.deleteOne({ _id: asset._id, ownerId });
 return true;
}

export async function assertOwnedMediaReferences(ownerId: string, mediaRefs: { mediaAssetId: string; url: string; purpose: MediaPurpose }[]) {
 if (mediaRefs.length === 0) return true;
 const ids = [...new Set(mediaRefs.map(({ mediaAssetId }) => mediaAssetId))];
 const assets = await MediaAssetModel.find({ _id: { $in: ids }, ownerId }).lean();
 if (assets.length !== ids.length) return false;
 const byId = new Map(assets.map((asset) => [asset._id.toString(), { secureUrl: asset.secureUrl, purpose: asset.purpose }]));
 return mediaRefs.every(({ mediaAssetId, url, purpose }) => {
  const asset = byId.get(mediaAssetId);
  return asset?.secureUrl === url && asset.purpose === purpose;
 });
}

export function parseMediaReferences(data: {
 bride: { photo?: { mediaAssetId: string; url: string } | null };
 groom: { photo?: { mediaAssetId: string; url: string } | null };
 gallery: { coverImage?: { mediaAssetId: string; url: string } | null; photos: { mediaAssetId?: string; url: string }[] };
 music: { mediaAssetId?: string | null; trackUrl: string };
}) {
 return [
  data.bride.photo ? { ...data.bride.photo, purpose: "bride-photo" as const } : null,
  data.groom.photo ? { ...data.groom.photo, purpose: "groom-photo" as const } : null,
  data.gallery.coverImage ? { ...data.gallery.coverImage, purpose: "cover-image" as const } : null,
  ...data.gallery.photos.filter(({ mediaAssetId }) => Boolean(mediaAssetId)).map(({ mediaAssetId, url }) => ({ mediaAssetId: mediaAssetId!, url, purpose: "gallery-image" as const })),
  data.music.mediaAssetId ? { mediaAssetId: data.music.mediaAssetId, url: data.music.trackUrl, purpose: "background-audio" as const } : null,
 ].filter((item): item is { mediaAssetId: string; url: string; purpose: MediaPurpose } => item !== null);
}

export function getLegacyMediaUrls(data: {
 gallery: { photos: { mediaAssetId?: string; url: string }[] };
 music: { mediaAssetId?: string | null; trackUrl: string };
}) {
 return [
  ...data.gallery.photos.filter((photo) => photo.url && !photo.mediaAssetId).map((photo) => photo.url),
  ...(data.music.trackUrl && !data.music.mediaAssetId ? [data.music.trackUrl] : []),
 ];
}

export function canRetainLegacyMediaUrls(data: Parameters<typeof getLegacyMediaUrls>[0], previousData?: Parameters<typeof getLegacyMediaUrls>[0]) {
 const available = new Map<string, number>();
 for (const url of previousData ? getLegacyMediaUrls(previousData) : []) available.set(url, (available.get(url) ?? 0) + 1);
 for (const url of getLegacyMediaUrls(data)) {
  const count = available.get(url) ?? 0;
  if (count === 0) return false;
  available.set(url, count - 1);
 }
 return true;
}
