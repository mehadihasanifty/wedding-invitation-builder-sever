import { model, Schema, type InferSchemaType } from "mongoose";
import { MEDIA_PURPOSES } from "./media.validation.js";

const mediaAssetSchema = new Schema({
 ownerId: { type: String, required: true, immutable: true, index: true },
 purpose: { type: String, enum: MEDIA_PURPOSES, required: true, immutable: true },
 assetId: { type: String, required: true, immutable: true, unique: true },
 publicId: { type: String, required: true, immutable: true, unique: true },
 resourceType: { type: String, enum: ["image", "video"], required: true, immutable: true },
 secureUrl: { type: String, required: true, immutable: true },
 format: { type: String, required: true, immutable: true },
 bytes: { type: Number, required: true, min: 1, immutable: true },
 width: { type: Number, min: 1, immutable: true },
 height: { type: Number, min: 1, immutable: true },
 originalFilename: { type: String, trim: true, maxlength: 255, immutable: true },
}, { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" });

mediaAssetSchema.index({ ownerId: 1, createdAt: -1 }, { name: "owner_media_recent" });

export type MediaAssetRecord = InferSchemaType<typeof mediaAssetSchema>;
export const MediaAssetModel = model("MediaAsset", mediaAssetSchema);
