import { model, Schema, Types } from "mongoose";
import type { InvitationDraftData } from "./invitation.validation.js";
import { templateRenderDefinitionSchema, type TemplateRenderDefinition } from "../templates/template-definition.js";

export interface InvitationTemplateSnapshot {
 snapshotVersion: 1;
 templateName: string;
 renderDefinition: TemplateRenderDefinition;
}

export interface InvitationDraftRecord {
 ownerId: string;
 templateId: Types.ObjectId;
 data: InvitationDraftData;
 templateSnapshot?: InvitationTemplateSnapshot;
 currentStep: number;
 status: "draft" | "published";
 publishedAt?: Date | null;
	publicSlug?: string;
	rsvpEnabled?: boolean;
	moderationStatus?: "active" | "restricted";
	moderationReason?: string | null;
 createdAt?: Date;
 updatedAt?: Date;
}

const textField = (maxlength: number) => ({ type: String, trim: true, maxlength });
const mediaReferenceSchema = new Schema({ mediaAssetId: { type: String, required: true, match: /^[a-f\d]{24}$/i }, url: textField(2048) }, { _id: false, strict: "throw" });

const brideSchema = new Schema({
 firstName: textField(80), lastName: textField(80), preferredName: textField(80), parents: textField(180),
 photo: { type: mediaReferenceSchema, default: null },
}, { _id: false, strict: "throw" });
const groomSchema = new Schema({
 firstName: textField(80), lastName: textField(80), preferredName: textField(80), parents: textField(180),
 photo: { type: mediaReferenceSchema, default: null },
}, { _id: false, strict: "throw" });
const familySchema = new Schema({
 hostLine: textField(240), brideFamily: textField(240), groomFamily: textField(240),
}, { _id: false, strict: "throw" });
const dateTimeSchema = new Schema({
 weddingDate: textField(10), weddingTime: textField(5), timeZone: textField(80),
}, { _id: false, strict: "throw" });
const eventSchema = new Schema({
 title: textField(100), date: textField(10), time: textField(5), venueName: textField(120), address: textField(240),
}, { _id: false, strict: "throw" });
const eventScheduleSchema = new Schema({ events: { type: [eventSchema], default: [], maxlength: 20 } }, { _id: false, strict: "throw" });
const venueSchema = new Schema({
 name: textField(140), addressLine1: textField(180), addressLine2: textField(180), city: textField(100),
 region: textField(100), postalCode: textField(24), country: textField(100), mapUrl: textField(2048),
}, { _id: false, strict: "throw" });
const messageSchema = new Schema({ headline: textField(140), body: textField(3000) }, { _id: false, strict: "throw" });
const photoSchema = new Schema({ url: textField(2048), mediaAssetId: { type: String, match: /^[a-f\d]{24}$/i }, altText: textField(160), caption: textField(180) }, { _id: false, strict: "throw" });
const gallerySchema = new Schema({ coverImage: { type: mediaReferenceSchema, default: null }, photos: { type: [photoSchema], default: [], maxlength: 30 } }, { _id: false, strict: "throw" });
const musicSchema = new Schema({ trackTitle: textField(120), trackUrl: textField(2048), mediaAssetId: { type: String, match: /^[a-f\d]{24}$/i, default: null } }, { _id: false, strict: "throw" });
const additionalDetailsSchema = new Schema({
 dressCode: textField(160), giftNote: textField(500), accommodation: textField(800), parking: textField(500), otherNotes: textField(1200),
}, { _id: false, strict: "throw" });

const invitationDataSchema = new Schema({
 bride: { type: brideSchema, required: true },
 groom: { type: groomSchema, required: true },
 family: { type: familySchema, required: true },
 dateTime: { type: dateTimeSchema, required: true },
 eventSchedule: { type: eventScheduleSchema, required: true },
 venue: { type: venueSchema, required: true },
 message: { type: messageSchema, required: true },
 gallery: { type: gallerySchema, required: true },
 music: { type: musicSchema, required: true },
 additionalDetails: { type: additionalDetailsSchema, required: true },
}, { _id: false, strict: "throw" });

const invitationDraftSchema = new Schema<InvitationDraftRecord>({
 ownerId: { type: String, required: true, immutable: true },
 templateId: { type: Schema.Types.ObjectId, ref: "Template", required: true, immutable: true },
 data: { type: invitationDataSchema, required: true },
 templateSnapshot: { type: Schema.Types.Mixed, immutable: true, validate: { validator: (value: unknown) => value === undefined || (typeof value === "object" && value !== null && "snapshotVersion" in value && value.snapshotVersion === 1 && "templateName" in value && typeof value.templateName === "string" && "renderDefinition" in value && templateRenderDefinitionSchema.safeParse(value.renderDefinition).success), message: "Template snapshot is invalid." } },
 currentStep: { type: Number, required: true, min: 0, max: 9, default: 0 },
 status: { type: String, enum: ["draft", "published"], required: true, default: "draft" },
 publishedAt: { type: Date, default: null },
	publicSlug: { type: String, trim: true, lowercase: true, minlength: 3, maxlength: 80 },
	rsvpEnabled: { type: Boolean, default: false },
	moderationStatus: { type: String, enum: ["active", "restricted"], default: "active", required: true },
	moderationReason: { type: String, trim: true, maxlength: 240, default: null },
}, { timestamps: true, strict: "throw" });

invitationDraftSchema.index({ ownerId: 1, updatedAt: -1 }, { name: "owner_drafts_recent" });
invitationDraftSchema.index({ ownerId: 1, status: 1, updatedAt: -1 }, { name: "owner_drafts_status_recent" });
invitationDraftSchema.index({ templateId: 1, status: 1 }, { name: "template_drafts_status" });
invitationDraftSchema.index({ publicSlug: 1 }, { name: "published_invitation_public_slug_unique", unique: true, sparse: true });
invitationDraftSchema.index({ status: 1, publishedAt: -1, _id: -1 }, { name: "public_invitation_sitemap" });

export const InvitationDraftModel = model<InvitationDraftRecord>("InvitationDraft", invitationDraftSchema);
