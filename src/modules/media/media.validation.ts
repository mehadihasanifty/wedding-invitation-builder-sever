import { z } from "zod";
import { createHash } from "node:crypto";

export const MEDIA_PURPOSES = ["bride-photo", "groom-photo", "cover-image", "gallery-image", "background-audio"] as const;
export type MediaPurpose = typeof MEDIA_PURPOSES[number];

export const mediaPurposeSchema = z.enum(MEDIA_PURPOSES);
export const mediaAssetIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

export const MEDIA_POLICIES: Record<MediaPurpose, { resourceType: "image" | "video"; allowedFormats: readonly string[]; maxBytes: number }> = {
 "bride-photo": { resourceType: "image", allowedFormats: ["jpg", "jpeg", "png", "webp"], maxBytes: 10 * 1024 * 1024 },
 "groom-photo": { resourceType: "image", allowedFormats: ["jpg", "jpeg", "png", "webp"], maxBytes: 10 * 1024 * 1024 },
 "cover-image": { resourceType: "image", allowedFormats: ["jpg", "jpeg", "png", "webp"], maxBytes: 12 * 1024 * 1024 },
 "gallery-image": { resourceType: "image", allowedFormats: ["jpg", "jpeg", "png", "webp"], maxBytes: 10 * 1024 * 1024 },
 "background-audio": { resourceType: "video", allowedFormats: ["mp3", "m4a", "ogg", "wav"], maxBytes: 20 * 1024 * 1024 },
};

export function getMediaFolder(ownerId: string, purpose: MediaPurpose) {
 // Hash the Better Auth ID so it is not exposed in public delivery URLs.
 return `wedding-invitations/${createHash("sha256").update(ownerId).digest("hex").slice(0, 24)}/${purpose}`;
}

export function validateMediaFileContent(file: { originalname: string; mimetype: string; size: number; buffer: Buffer }, purpose: MediaPurpose) {
 const policy = MEDIA_POLICIES[purpose];
 const extension = file.originalname.split(".").pop()?.toLowerCase() ?? "";
 if (file.size < 1 || file.size > policy.maxBytes) return `This file must be smaller than ${Math.floor(policy.maxBytes / (1024 * 1024))} MB.`;
 if (!policy.allowedFormats.includes(extension) || !isAllowedMimeType(file.mimetype, purpose) || !hasExpectedFileSignature(file.buffer, extension)) {
  return `Choose a valid ${policy.allowedFormats.join(", ")} file.`;
 }
 return null;
}

function isAllowedMimeType(mimeType: string, purpose: MediaPurpose) {
 const allowed = purpose === "background-audio"
  ? ["audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav", "audio/x-wav", "audio/wave"]
  : ["image/jpeg", "image/png", "image/webp"];
 return allowed.includes(mimeType.toLowerCase());
}

function hasExpectedFileSignature(buffer: Buffer, format: string) {
 if (format === "jpg" || format === "jpeg") return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
 if (format === "png") return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
 if (format === "webp") return buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
 if (format === "ogg") return buffer.length >= 4 && buffer.toString("ascii", 0, 4) === "OggS";
 if (format === "wav") return buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WAVE";
 if (format === "m4a") return buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp" && ["M4A ", "isom", "mp42", "M4V ", "MSNV"].includes(buffer.toString("ascii", 8, 12));
 if (format === "mp3") return buffer.length >= 3 && (buffer.toString("ascii", 0, 3) === "ID3" || (buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0));
 return false;
}
