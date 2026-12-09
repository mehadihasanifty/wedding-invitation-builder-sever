import { z } from "zod";
import { templateIdSchema } from "../templates/template.validation.js";
import { mediaAssetIdSchema } from "../media/media.validation.js";

const limitedText = (max: number) => z.string().trim().max(max);
const timeZone = limitedText(80).refine((value) => {
 if (!value) return true;
 try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; }
 catch { return false; }
}, "Use an IANA time zone such as Asia/Dhaka.");
const validDate = z.string().refine((value) => {
 if (value === "") return true;
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
 const parsed = new Date(`${value}T00:00:00.000Z`);
 return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Enter a real calendar date.");
const validTime = z.string().refine((value) => value === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), "Enter a valid time.");
const cloudinaryImageUrl = limitedText(2048).refine((value) => {
 if (value === "") return true;
 try {
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "res.cloudinary.com" && /^\/[a-zA-Z0-9_-]+\/image\/upload\/.+/.test(url.pathname);
 } catch { return false; }
}, "Use a Cloudinary image URL or leave this field blank.");
const cloudinaryAudioUrl = limitedText(2048).refine((value) => {
 if (value === "") return true;
 try {
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "res.cloudinary.com" && /^\/[a-zA-Z0-9_-]+\/(?:video|raw)\/upload\/.+/.test(url.pathname);
 } catch { return false; }
}, "Use a Cloudinary audio URL or leave this field blank.");
const mediaReference = z.object({ mediaAssetId: mediaAssetIdSchema, url: cloudinaryImageUrl.refine(Boolean) }).strict();
const webUrl = limitedText(2048).refine((value) => {
 if (value === "") return true;
 try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:"; }
 catch { return false; }
}, "Enter a valid web URL or leave this field blank.");

export const invitationDraftDataSchema = z.object({
 bride: z.object({ firstName: limitedText(80), lastName: limitedText(80), preferredName: limitedText(80), parents: limitedText(180), photo: mediaReference.nullable().optional() }).strict(),
 groom: z.object({ firstName: limitedText(80), lastName: limitedText(80), preferredName: limitedText(80), parents: limitedText(180), photo: mediaReference.nullable().optional() }).strict(),
 family: z.object({ hostLine: limitedText(240), brideFamily: limitedText(240), groomFamily: limitedText(240) }).strict(),
 dateTime: z.object({ weddingDate: validDate, weddingTime: validTime, timeZone }).strict(),
 eventSchedule: z.object({ events: z.array(z.object({ title: limitedText(100), date: validDate, time: validTime, venueName: limitedText(120), address: limitedText(240) }).strict()).max(20) }).strict(),
 venue: z.object({ name: limitedText(140), addressLine1: limitedText(180), addressLine2: limitedText(180), city: limitedText(100), region: limitedText(100), postalCode: limitedText(24), country: limitedText(100), mapUrl: webUrl }).strict(),
 message: z.object({ headline: limitedText(140), body: limitedText(3000) }).strict(),
 gallery: z.object({ coverImage: mediaReference.nullable().optional(), photos: z.array(z.object({ url: cloudinaryImageUrl, mediaAssetId: mediaAssetIdSchema.optional(), altText: limitedText(160), caption: limitedText(180) }).strict().refine((photo) => !photo.url || Boolean(photo.mediaAssetId) || photo.url.startsWith("https://res.cloudinary.com/"), "Choose an owned Cloudinary upload for each gallery image.")).max(30) }).strict(),
 music: z.object({ trackTitle: limitedText(120), trackUrl: cloudinaryAudioUrl, mediaAssetId: mediaAssetIdSchema.nullable().optional() }).strict(),
 additionalDetails: z.object({ dressCode: limitedText(160), giftNote: limitedText(500), accommodation: limitedText(800), parking: limitedText(500), otherNotes: limitedText(1200) }).strict(),
}).strict();

export const createInvitationDraftSchema = z.object({
 templateId: templateIdSchema,
 data: invitationDraftDataSchema,
 currentStep: z.number().int().min(0).max(9),
}).strict();

export const updateInvitationDraftSchema = z.object({
 data: invitationDraftDataSchema,
 currentStep: z.number().int().min(0).max(9),
}).strict();

export const invitationDraftIdSchema = templateIdSchema;
export const publicInvitationSlugSchema = z.string().trim().toLowerCase().min(3).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and single hyphens.");
export const publishInvitationSchema = z.object({ slug: publicInvitationSlugSchema.optional() }).strict();
export const updateInvitationSlugSchema = z.object({ slug: publicInvitationSlugSchema }).strict();
export const publicSlugParamSchema = publicInvitationSlugSchema;
export const rsvpSubmissionSchema = z.object({
	guestName: z.string().trim().min(1).max(100),
	response: z.enum(["attending", "declined"]),
	attendeeCount: z.number().int().min(0).max(10),
	message: z.string().trim().max(500).optional().default(""),
}).strict().refine((value) => value.response === "attending" ? value.attendeeCount >= 1 : value.attendeeCount === 0, {
	message: "Attendee count must be at least one for attending and zero for declining.", path: ["attendeeCount"],
});
export const rsvpSettingsSchema = z.object({ enabled: z.boolean() }).strict();
export const guestListQuerySchema = z.object({
	q: z.string().trim().max(100).optional().transform((value) => value || undefined),
	status: z.enum(["all", "attending", "declined"]).default("all"),
	page: z.coerce.number().int().min(1).max(100_000).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
export const visitorIdSchema = z.string().uuid();
export const invitationListQuerySchema = z.object({
 q: z.string().trim().max(100).optional().transform((value) => value || undefined),
 status: z.enum(["all", "draft", "published"]).default("all"),
 sort: z.enum(["recent", "oldest", "names"]).default("recent"),
 page: z.coerce.number().int().min(1).max(100_000).default(1),
 limit: z.coerce.number().int().min(1).max(36).default(12),
}).strict();
export type InvitationDraftData = z.infer<typeof invitationDraftDataSchema>;
export type InvitationListQuery = z.infer<typeof invitationListQuerySchema>;
export type RsvpSubmission = z.infer<typeof rsvpSubmissionSchema>;
export type GuestListQuery = z.infer<typeof guestListQuerySchema>;
