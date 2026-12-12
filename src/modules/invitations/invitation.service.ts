import mongoose, { Types } from "mongoose";
import { TemplateModel } from "../templates/template.model.js";
import { normalizeTemplateRenderDefinition } from "../templates/template-definition.js";
import { InvitationDraftModel, type InvitationDraftRecord, type InvitationTemplateSnapshot } from "./invitation.model.js";
import { GuestResponseModel } from "./guest-response.model.js";
import { InvitationViewModel } from "./invitation-view.model.js";
import type { InvitationDraftData, InvitationListQuery } from "./invitation.validation.js";
import { assertOwnedMediaReferences, canRetainLegacyMediaUrls, deleteOwnedMedia, parseMediaReferences } from "../media/media.service.js";

export interface InvitationDraftView {
 id: string;
 templateId: string;
 data: InvitationDraftData;
 templateSnapshot?: InvitationTemplateSnapshot;
 currentStep: number;
 status: "draft" | "published";
	publicSlug?: string;
	publishedAt?: string | null;
	rsvpEnabled: boolean;
	moderationStatus: "active" | "restricted";
	moderationReason?: string | null;
 updatedAt: string;
}

type PersistedDraft = Pick<InvitationDraftRecord, "templateId" | "data" | "templateSnapshot" | "currentStep" | "status" | "publicSlug" | "publishedAt" | "rsvpEnabled" | "moderationStatus" | "moderationReason" | "updatedAt"> & { _id: Types.ObjectId };

function toDraftView(draft: PersistedDraft): InvitationDraftView {
 const data: InvitationDraftData = {
  ...draft.data,
  bride: { ...draft.data.bride, photo: draft.data.bride.photo ?? null },
  groom: { ...draft.data.groom, photo: draft.data.groom.photo ?? null },
  gallery: { ...draft.data.gallery, coverImage: draft.data.gallery.coverImage ?? null, photos: draft.data.gallery.photos.map((photo) => ({ ...photo, mediaAssetId: photo.mediaAssetId ?? undefined })) },
  music: { ...draft.data.music, mediaAssetId: draft.data.music.mediaAssetId ?? null },
 };
 return {
  id: draft._id.toString(), templateId: draft.templateId.toString(),
  data, ...(draft.templateSnapshot ? { templateSnapshot: draft.templateSnapshot } : {}), currentStep: draft.currentStep, status: draft.status,
	...(draft.publicSlug ? { publicSlug: draft.publicSlug } : {}), publishedAt: draft.publishedAt?.toISOString() ?? null, rsvpEnabled: draft.rsvpEnabled ?? false,
	moderationStatus: draft.moderationStatus ?? "active", moderationReason: draft.moderationReason ?? null,
  updatedAt: draft.updatedAt?.toISOString() ?? new Date().toISOString(),
 };
}

export interface PublicInvitationView {
	slug: string;
	title: string;
	description: string;
	publishedAt: string;
	data: Omit<InvitationDraftData, "bride" | "groom" | "gallery" | "music"> & {
		bride: Omit<InvitationDraftData["bride"], "photo"> & { photo: { url: string } | null };
		groom: Omit<InvitationDraftData["groom"], "photo"> & { photo: { url: string } | null };
		gallery: Omit<InvitationDraftData["gallery"], "photos" | "coverImage"> & { coverImage: { url: string } | null; photos: { url: string; altText: string; caption: string }[] };
		music: Omit<InvitationDraftData["music"], "mediaAssetId">;
	};
	templateSnapshot: InvitationTemplateSnapshot;
	artworkUrl: string | null;
	rsvpEnabled: boolean;
}

export function toPublicInvitationData(data: InvitationDraftData): PublicInvitationView["data"] {
	const { mediaAssetId: _brideMediaId, ...bridePhoto } = data.bride.photo ?? { mediaAssetId: "", url: "" };
	const { mediaAssetId: _groomMediaId, ...groomPhoto } = data.groom.photo ?? { mediaAssetId: "", url: "" };
	const { mediaAssetId: _coverMediaId, ...coverImage } = data.gallery.coverImage ?? { mediaAssetId: "", url: "" };
	return {
		...data,
		bride: { ...data.bride, photo: bridePhoto.url ? { url: bridePhoto.url } : null },
		groom: { ...data.groom, photo: groomPhoto.url ? { url: groomPhoto.url } : null },
		gallery: { ...data.gallery, coverImage: coverImage.url ? { url: coverImage.url } : null, photos: data.gallery.photos.map(({ mediaAssetId: _id, ...photo }) => photo) },
		music: (({ mediaAssetId: _id, ...music }) => music)(data.music),
	};
}

export function getInvitationPublishIssues(data: InvitationDraftData) {
	const issues: { path: string; message: string }[] = [];
	if (!(data.bride.preferredName || data.bride.firstName).trim() || !data.bride.lastName.trim()) issues.push({ path: "bride", message: "Add the bride’s first and last name." });
	if (!(data.groom.preferredName || data.groom.firstName).trim() || !data.groom.lastName.trim()) issues.push({ path: "groom", message: "Add the groom’s first and last name." });
	if (!data.dateTime.weddingDate || !data.dateTime.weddingTime || !data.dateTime.timeZone) issues.push({ path: "dateTime", message: "Add the wedding date, local time, and time zone." });
	if (!data.eventSchedule.events.some((event) => event.title.trim() && event.date && event.time)) issues.push({ path: "eventSchedule", message: "Add at least one scheduled wedding event with a date and time." });
	if (!data.venue.name.trim() || !data.venue.addressLine1.trim() || !data.venue.city.trim() || !data.venue.country.trim()) issues.push({ path: "venue", message: "Complete the venue name and address before publishing." });
	return issues;
}

function slugifyInvitation(data: InvitationDraftData) {
	const names = [data.bride.preferredName || data.bride.firstName, data.groom.preferredName || data.groom.firstName]
		.filter(Boolean).join("-").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 68).replace(/-$/g, "");
	return names || "our-wedding";
}

function conflictError() { return Object.assign(new Error("That public URL is already in use. Choose another slug."), { status: 409 }); }

export async function publishOwnedInvitation(ownerId: string, invitationId: string, requestedSlug?: string) {
	const existing = await InvitationDraftModel.findOne(buildOwnedDraftFilter(ownerId, invitationId)).lean();
	if (!existing) return null;
	if (existing.moderationStatus === "restricted") throw Object.assign(new Error("This invitation is restricted by an administrator and cannot be published. Contact support if you believe this is a mistake."), { status: 403 });
	const issues = getInvitationPublishIssues(existing.data);
	if (issues.length) throw Object.assign(new Error("Complete the required invitation details before publishing."), { status: 422, details: issues });
	const base = requestedSlug ?? existing.publicSlug ?? slugifyInvitation(existing.data);
	for (let suffix = 1; suffix <= 25; suffix += 1) {
		const candidate = suffix === 1 ? base : `${base.slice(0, 76 - String(suffix).length)}-${suffix}`;
		const collision = await InvitationDraftModel.exists({ publicSlug: candidate, _id: { $ne: invitationId } });
		if (collision) {
			if (requestedSlug || existing.publicSlug) throw conflictError();
			continue;
		}
		try {
			const published = await InvitationDraftModel.findOneAndUpdate(
				{ _id: invitationId, ownerId, status: { $in: ["draft", "published"] }, updatedAt: existing.updatedAt },
				{ $set: { status: "published", publicSlug: candidate, publishedAt: existing.publishedAt ?? new Date() } },
				{ new: true, runValidators: true },
			).lean();
			if (!published) {
				const stillOwned = await InvitationDraftModel.exists(buildOwnedDraftFilter(ownerId, invitationId));
				if (stillOwned) throw Object.assign(new Error("The invitation changed while it was being published. Review it and try again."), { status: 409 });
			}
			return published ? toDraftView(published) : null;
		} catch (error) {
			if (!(typeof error === "object" && error !== null && "code" in error && error.code === 11000)) throw error;
			if (requestedSlug || existing.publicSlug) throw conflictError();
		}
	}
	throw conflictError();
}

export async function unpublishOwnedInvitation(ownerId: string, invitationId: string) {
	const draft = await InvitationDraftModel.findOneAndUpdate(
		{ _id: invitationId, ownerId, status: "published" },
		{ $set: { status: "draft", publishedAt: null } },
		{ new: true, runValidators: true },
	).lean();
	return draft ? toDraftView(draft) : null;
}

export async function updateOwnedInvitationSlug(ownerId: string, invitationId: string, slug: string) {
	try {
		const draft = await InvitationDraftModel.findOneAndUpdate(
			{ _id: invitationId, ownerId, status: "published" },
			{ $set: { publicSlug: slug } },
			{ new: true, runValidators: true },
		).lean();
		return draft ? toDraftView(draft) : null;
	} catch (error) {
		if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) throw conflictError();
		throw error;
	}
}

export async function findPublicInvitation(slug: string): Promise<PublicInvitationView | null> {
	const record = await InvitationDraftModel.findOne(buildPublicInvitationFilter(slug)).lean();
	if (!record?.publishedAt) return null;
	const template = await TemplateModel.findById(record.templateId).lean();
	const templateSnapshot = record.templateSnapshot ?? (template ? {
		snapshotVersion: 1 as const,
		templateName: template.name,
		renderDefinition: normalizeTemplateRenderDefinition(template.renderDefinition, { styles: template.styles, colors: template.colors, headingFont: template.designInfo.headingFont, bodyFont: template.designInfo.bodyFont }),
	} : null);
	if (!templateSnapshot) return null;
	const names = [record.data.bride.preferredName || record.data.bride.firstName, record.data.groom.preferredName || record.data.groom.firstName].filter(Boolean).join(" & ");
	const description = record.data.message.body.trim() || `Join us to celebrate ${names || "a wedding"}.`;
	return {
		slug, title: names ? `${names} — Wedding Invitation` : "Wedding Invitation", description: description.slice(0, 300),
		publishedAt: record.publishedAt.toISOString(), data: toPublicInvitationData(record.data), templateSnapshot, artworkUrl: template?.previewImageUrl ?? null,
		rsvpEnabled: record.rsvpEnabled ?? false,
	};
}

export const INVITATION_SITEMAP_PAGE_SIZE = 40_000;

export function buildPublicInvitationSitemapFilter(): mongoose.QueryFilter<InvitationDraftRecord> {
 return {
  status: "published",
  moderationStatus: { $ne: "restricted" },
  publishedAt: { $ne: null },
  publicSlug: { $type: "string", $regex: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
 };
}

export async function listPublishedInvitationSitemapEntries(page?: number) {
 const filter = buildPublicInvitationSitemapFilter();
 const total = await InvitationDraftModel.countDocuments(filter);
 const pages = Math.ceil(total / INVITATION_SITEMAP_PAGE_SIZE);
 const records = page === undefined ? [] : await InvitationDraftModel.find(filter)
  .select("publicSlug publishedAt updatedAt")
  .sort({ publishedAt: -1, _id: -1 })
  .skip((page - 1) * INVITATION_SITEMAP_PAGE_SIZE)
  .limit(INVITATION_SITEMAP_PAGE_SIZE)
  .lean();
 return {
  entries: records.flatMap((record) => record.publicSlug && record.publishedAt
   ? [{ slug: record.publicSlug, lastModified: (record.updatedAt ?? record.publishedAt).toISOString() }]
   : []),
  pagination: { page: page ?? null, limit: INVITATION_SITEMAP_PAGE_SIZE, total, pages },
 };
}

export async function setOwnedRsvpEnabled(ownerId: string, invitationId: string, enabled: boolean) {
	const invitation = await InvitationDraftModel.findOneAndUpdate(
		{ _id: invitationId, ownerId, status: { $in: ["draft", "published"] } },
		{ $set: { rsvpEnabled: enabled } },
		{ new: true },
	).select("_id rsvpEnabled").lean();
	return invitation ? { invitationId: invitation._id.toString(), enabled: invitation.rsvpEnabled ?? false } : null;
}

export async function findPublicRsvpInvitation(slug: string) {
	return InvitationDraftModel.findOne({ publicSlug: slug, status: "published", moderationStatus: { $ne: "restricted" }, rsvpEnabled: true }).select("_id ownerId").lean();
}

export function buildOwnedDraftFilter(ownerId: string, draftId: string): mongoose.QueryFilter<InvitationDraftRecord> {
 return { _id: draftId, ownerId, status: { $in: ["draft", "published"] } };
}

export function buildPublicInvitationFilter(slug: string): mongoose.QueryFilter<InvitationDraftRecord> {
	return { publicSlug: slug, status: "published", moderationStatus: { $ne: "restricted" } };
}

export function buildOwnedInvitationListFilter(ownerId: string, query: Pick<InvitationListQuery, "q" | "status">): mongoose.QueryFilter<InvitationDraftRecord> {
 const filter: mongoose.QueryFilter<InvitationDraftRecord> = {
  ownerId,
  status: query.status === "all" ? { $in: ["draft", "published"] } : query.status,
 };
 if (query.q) {
  const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const expression = new RegExp(escaped, "i");
  filter.$or = [
   { "data.bride.firstName": expression }, { "data.bride.lastName": expression }, { "data.bride.preferredName": expression },
   { "data.groom.firstName": expression }, { "data.groom.lastName": expression }, { "data.groom.preferredName": expression },
   { "templateSnapshot.templateName": expression },
  ];
 }
 return filter;
}

export async function listOwnedInvitations(ownerId: string, query: InvitationListQuery) {
 const filter = buildOwnedInvitationListFilter(ownerId, query);
 const sort: Record<string, 1 | -1> = query.sort === "oldest"
  ? { createdAt: 1, _id: 1 }
  : query.sort === "names"
   ? { "data.bride.firstName": 1, "data.groom.firstName": 1, _id: 1 }
   : { updatedAt: -1, _id: -1 };
 const [records, total, draftCount, publishedCount] = await Promise.all([
  InvitationDraftModel.find(filter).sort(sort).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
  InvitationDraftModel.countDocuments(filter),
  InvitationDraftModel.countDocuments({ ownerId, status: "draft" }),
  InvitationDraftModel.countDocuments({ ownerId, status: "published" }),
 ]);
 const templateIds = [...new Map(records.map((record) => [record.templateId.toString(), record.templateId])).values()];
 const templates = await TemplateModel.find({ _id: { $in: templateIds } }).select("name slug previewImageUrl").lean();
 const templateById = new Map(templates.map((template) => [template._id.toString(), template]));
 const invitations = records.map((record) => {
  const template = templateById.get(record.templateId.toString());
  const bride = record.data.bride.preferredName || record.data.bride.firstName;
  const groom = record.data.groom.preferredName || record.data.groom.firstName;
  const coupleNames = [bride, groom].filter(Boolean).join(" & ");
  return {
   id: record._id.toString(), templateId: record.templateId.toString(),
   templateName: record.templateSnapshot?.templateName ?? template?.name ?? "Invitation template",
   templateSlug: template?.slug ?? null,
   previewImageUrl: template?.previewImageUrl ?? null,
   coupleNames,
   status: record.status,
   moderationStatus: record.moderationStatus ?? "active",
   moderationReason: record.moderationReason ?? null,
   currentStep: record.currentStep,
   createdAt: record.createdAt?.toISOString() ?? new Date().toISOString(),
   updatedAt: record.updatedAt?.toISOString() ?? new Date().toISOString(),
  };
 });
 const pages = Math.ceil(total / query.limit);
 return {
  invitations,
  pagination: { page: query.page, limit: query.limit, total, pages, hasNextPage: query.page < pages, hasPreviousPage: query.page > 1 && pages > 0 },
  summary: { total: draftCount + publishedCount, drafts: draftCount, published: publishedCount },
 };
}

export async function createInvitationDraft(ownerId: string, input: { templateId: string; data: InvitationDraftData; currentStep: number }) {
 if (!await assertOwnedMediaReferences(ownerId, parseMediaReferences(input.data))) throw Object.assign(new Error("One or more media files do not belong to this account."), { status: 403 });
 if (!canRetainLegacyMediaUrls(input.data)) throw Object.assign(new Error("Upload each new photo or audio file through your account before saving."), { status: 400 });
 const template = await TemplateModel.findOne({ _id: input.templateId, status: "published" }).lean();
 if (!template) return null;
 const templateSnapshot: InvitationTemplateSnapshot = {
  snapshotVersion: 1,
  templateName: template.name,
  renderDefinition: normalizeTemplateRenderDefinition(template.renderDefinition, { styles: template.styles, colors: template.colors, headingFont: template.designInfo.headingFont, bodyFont: template.designInfo.bodyFont }),
 };
 const draft = await InvitationDraftModel.create({
  ownerId,
  templateId: new Types.ObjectId(input.templateId),
  data: input.data,
  templateSnapshot,
  currentStep: input.currentStep,
  status: "draft",
 });
 return toDraftView(draft);
}

export async function findOwnedInvitationDraft(ownerId: string, draftId: string) {
 const draft = await InvitationDraftModel.findOne(buildOwnedDraftFilter(ownerId, draftId)).lean();
 return draft ? toDraftView(draft) : null;
}

export async function duplicateOwnedInvitation(ownerId: string, invitationId: string) {
 const source = await InvitationDraftModel.findOne(buildOwnedDraftFilter(ownerId, invitationId)).lean();
 if (!source) return null;
 if (!await assertOwnedMediaReferences(ownerId, parseMediaReferences(source.data))) throw Object.assign(new Error("One or more media files are no longer available to this account."), { status: 409 });
 const duplicate = await InvitationDraftModel.create({
  ownerId,
  templateId: source.templateId,
  data: source.data,
  ...(source.templateSnapshot ? { templateSnapshot: source.templateSnapshot } : {}),
  currentStep: source.currentStep,
  status: "draft",
 });
 return toDraftView(duplicate);
}

export async function deleteOwnedInvitation(ownerId: string, invitationId: string) {
 const invitation = await InvitationDraftModel.findOne(buildOwnedDraftFilter(ownerId, invitationId)).lean();
 if (!invitation) return false;
 const mediaIds = [...new Set(parseMediaReferences(invitation.data).map(({ mediaAssetId }) => mediaAssetId))];
 const deleted = await InvitationDraftModel.deleteOne(buildOwnedDraftFilter(ownerId, invitationId));
 if (deleted.deletedCount !== 1) return false;
 await Promise.all([
  GuestResponseModel.deleteMany({ ownerId, invitationId: invitation._id }),
  InvitationViewModel.deleteMany({ ownerId, invitationId: invitation._id }),
 ]);
 for (const mediaAssetId of mediaIds) {
  const inUse = await InvitationDraftModel.exists({
   ownerId,
   $or: [
    { "data.bride.photo.mediaAssetId": mediaAssetId }, { "data.groom.photo.mediaAssetId": mediaAssetId },
    { "data.gallery.coverImage.mediaAssetId": mediaAssetId }, { "data.gallery.photos.mediaAssetId": mediaAssetId },
    { "data.music.mediaAssetId": mediaAssetId },
   ],
  });
  if (!inUse) {
   try { await deleteOwnedMedia(ownerId, mediaAssetId); }
   catch { /* The invitation is deleted; a failed Cloudinary cleanup must not restore it. */ }
  }
 }
 return true;
}

export async function updateOwnedInvitationDraft(ownerId: string, draftId: string, input: { data: InvitationDraftData; currentStep: number }) {
 const existing = await InvitationDraftModel.findOne(buildOwnedDraftFilter(ownerId, draftId)).lean();
 if (!existing) return null;
 if (!await assertOwnedMediaReferences(ownerId, parseMediaReferences(input.data))) throw Object.assign(new Error("One or more media files do not belong to this account."), { status: 403 });
 if (!canRetainLegacyMediaUrls(input.data, existing.data)) throw Object.assign(new Error("Upload each new photo or audio file through your account before saving."), { status: 400 });
 const draft = await InvitationDraftModel.findOneAndUpdate(
  buildOwnedDraftFilter(ownerId, draftId),
  { $set: { data: input.data, currentStep: input.currentStep } },
  { new: true, runValidators: true },
 ).lean();
 return draft ? toDraftView(draft) : null;
}
