import type { RequestHandler } from "express";
import { sendError, sendSuccess } from "../../shared/api-response.js";
import { createInvitationDraftSchema, guestListQuerySchema, invitationDraftIdSchema, publicSlugParamSchema, publishInvitationSchema, rsvpSettingsSchema, rsvpSubmissionSchema, updateInvitationSlugSchema, updateInvitationDraftSchema, visitorIdSchema } from "./invitation.validation.js";
import { createInvitationDraft, deleteOwnedInvitation, duplicateOwnedInvitation, findOwnedInvitationDraft, findPublicInvitation, listOwnedInvitations, listPublishedInvitationSitemapEntries, publishOwnedInvitation, setOwnedRsvpEnabled, unpublishOwnedInvitation, updateOwnedInvitationDraft, updateOwnedInvitationSlug } from "./invitation.service.js";
import { invitationListQuerySchema } from "./invitation.validation.js";
import { exportOwnedGuestResponses, getOwnedInvitationAnalytics, listOwnedGuestResponses, recordPublicInvitationView, submitPublicRsvp } from "./rsvp.service.js";
import type { AuthInstance } from "../auth/auth.js";
import { env } from "../../config/env.js";
import { emailService } from "../notifications/email.service.js";
import { getNotificationPreferences } from "../notifications/notification-preference.service.js";
import { sitemapPageQuerySchema } from "../../shared/sitemap.validation.js";

function coupleName(invitation: { data: { bride: { preferredName: string; firstName: string }; groom: { preferredName: string; firstName: string } } }) {
	return [invitation.data.bride.preferredName || invitation.data.bride.firstName, invitation.data.groom.preferredName || invitation.data.groom.firstName].filter(Boolean).join(" & ") || "there";
}

async function notifySafely(event: string, operation: () => Promise<unknown>) {
	try { await operation(); } catch (error) { console.warn("notification.delivery_failed", { event, errorType: error instanceof Error ? error.name : "unknown" }); }
}

async function sendInvitationNotification(ownerId: string, email: string, invitation: NonNullable<Awaited<ReturnType<typeof publishOwnedInvitation>>>, event: "published" | "updated" | "unpublished") {
	const prefs = await getNotificationPreferences(ownerId);
	if (!prefs.invitationEmailsEnabled) return;
	const couple = coupleName(invitation);
	if (event === "published" && invitation.publicSlug) return emailService.sendInvitationPublished(email, couple, new URL(`/invite/${invitation.publicSlug}`, env.CLIENT_ORIGIN).toString(), invitation.id, invitation.publishedAt);
	if (event === "updated" && invitation.status === "published" && invitation.publicSlug) return emailService.sendInvitationUpdated(email, couple, new URL(`/invite/${invitation.publicSlug}`, env.CLIENT_ORIGIN).toString(), invitation.id);
	if (event === "unpublished") return emailService.sendInvitationUnpublished(email, couple, invitation.id);
}

export const listDrafts: RequestHandler = async (req, res, next) => {
 try {
  const parsed = invitationListQuerySchema.safeParse(req.query);
  if (!parsed.success) return sendError(res, "Invitation list filters are invalid.", 400, parsed.error.flatten());
  const ownerId = req.authSession?.user.id;
  if (!ownerId) return sendError(res, "Authentication is required.", 401);
  return sendSuccess(res, "Invitations retrieved.", await listOwnedInvitations(ownerId, parsed.data));
 } catch (error) { return next(error); }
};

export const getPublicInvitation: RequestHandler = async (req, res, next) => {
	try {
		const parsed = publicSlugParamSchema.safeParse(req.params.slug);
		if (!parsed.success) return sendError(res, "Invitation was not found.", 404);
		const invitation = await findPublicInvitation(parsed.data);
		if (!invitation) return sendError(res, "Invitation was not found.", 404);
		return sendSuccess(res, "Published invitation retrieved.", invitation);
	} catch (error) { return next(error); }
};

export const getPublicInvitationSitemap: RequestHandler = async (_req, res, next) => {
	try {
		const parsed = sitemapPageQuerySchema.safeParse(_req.query);
		if (!parsed.success) return sendError(res, "Sitemap page is invalid.", 400, parsed.error.flatten());
		res.set("Cache-Control", "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400");
		return sendSuccess(res, "Published invitation sitemap entries retrieved.", await listPublishedInvitationSitemapEntries(parsed.data.page));
	} catch (error) { return next(error); }
};

export function submitRsvp(auth: AuthInstance): RequestHandler {
	return async (req, res, next) => {
	try {
		const slug = publicSlugParamSchema.safeParse(req.params.slug);
		const submission = rsvpSubmissionSchema.safeParse(req.body);
		if (!slug.success) return sendError(res, "This invitation is not accepting responses.", 404);
		if (!submission.success) return sendError(res, "Please check the RSVP details and try again.", 400, submission.error.flatten());
		const result = await submitPublicRsvp(slug.data, submission.data);
		if (!result) return sendError(res, "This invitation is not accepting responses.", 404);
		void notifySafely("rsvp", async () => {
			const preferences = await getNotificationPreferences(result.ownerId);
			if (!preferences.rsvpEmailsEnabled) return;
			const context = await auth.$context;
			const owner = await context.internalAdapter.findUserById(result.ownerId);
			if (owner) await emailService.sendRsvp(owner.email, result.coupleName, "A guest", submission.data.response, submission.data.attendeeCount, new URL("/dashboard", env.CLIENT_ORIGIN).toString(), result.responseId);
		});
		return sendSuccess(res, "Your response has been received. Thank you.", { submitted: true }, 201);
	} catch (error) { return next(error); }
	};
}

export const trackPublicView: RequestHandler = async (req, res, next) => {
	try {
		const slug = publicSlugParamSchema.safeParse(req.params.slug);
		const visitorId = visitorIdSchema.safeParse(req.body?.visitorId);
		if (!slug.success || !visitorId.success) return sendError(res, "The view event is invalid.", 400);
		if (!await recordPublicInvitationView(slug.data, visitorId.data)) return sendError(res, "Invitation was not found.", 404);
		return sendSuccess(res, "Invitation view recorded.", { recorded: true }, 202);
	} catch (error) { return next(error); }
};

export const setRsvpSettings: RequestHandler = async (req, res, next) => {
	try {
		const id = invitationDraftIdSchema.safeParse(req.params.id);
		const settings = rsvpSettingsSchema.safeParse(req.body);
		if (!id.success) return sendError(res, "Invitation was not found.", 404);
		if (!settings.success) return sendError(res, "RSVP settings are invalid.", 400, settings.error.flatten());
		const ownerId = req.authSession?.user.id;
		if (!ownerId) return sendError(res, "Authentication is required.", 401);
		const result = await setOwnedRsvpEnabled(ownerId, id.data, settings.data.enabled);
		if (!result) return sendError(res, "Invitation was not found.", 404);
		return sendSuccess(res, settings.data.enabled ? "RSVP is enabled." : "RSVP is disabled.", result);
	} catch (error) { return next(error); }
};

export const listGuestResponses: RequestHandler = async (req, res, next) => {
	try {
		const id = invitationDraftIdSchema.safeParse(req.params.id);
		const query = guestListQuerySchema.safeParse(req.query);
		if (!id.success) return sendError(res, "Invitation was not found.", 404);
		if (!query.success) return sendError(res, "Guest list filters are invalid.", 400, query.error.flatten());
		const ownerId = req.authSession?.user.id;
		if (!ownerId) return sendError(res, "Authentication is required.", 401);
		return sendSuccess(res, "Guest responses retrieved.", await listOwnedGuestResponses(ownerId, id.data, query.data));
	} catch (error) { return next(error); }
};

function csvCell(value: string | number) {
	const safe = String(value).replace(/^[=+@\-]/, "'$&");
	return `"${safe.replace(/"/g, '""')}"`;
}

export const exportGuestResponses: RequestHandler = async (req, res, next) => {
	try {
		const id = invitationDraftIdSchema.safeParse(req.params.id);
		if (!id.success) return sendError(res, "Invitation was not found.", 404);
		const ownerId = req.authSession?.user.id;
		if (!ownerId) return sendError(res, "Authentication is required.", 401);
		const { responses, truncated } = await exportOwnedGuestResponses(ownerId, id.data);
		const rows = [["Guest name", "RSVP", "Attendees", "Message", "Submitted at"], ...responses.map((guest) => [guest.guestName, guest.response, guest.attendeeCount, guest.message, guest.createdAt?.toISOString() ?? ""])];
		if (truncated) rows.push(["Export note", "First 10,000 responses shown", "", "Narrow the guest list or contact support for a larger export.", ""]);
		const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
		res.type("text/csv; charset=utf-8").set("Content-Disposition", `attachment; filename="invitation-${id.data}-guests.csv"`);
		return res.status(200).send(csv);
	} catch (error) { return next(error); }
};

export const invitationAnalytics: RequestHandler = async (req, res, next) => {
	try {
		const id = invitationDraftIdSchema.safeParse(req.params.id);
		if (!id.success) return sendError(res, "Invitation was not found.", 404);
		const ownerId = req.authSession?.user.id;
		if (!ownerId) return sendError(res, "Authentication is required.", 401);
		return sendSuccess(res, "Invitation analytics retrieved.", await getOwnedInvitationAnalytics(ownerId, id.data));
	} catch (error) { return next(error); }
};

export const publishDraft: RequestHandler = async (req, res, next) => {
	try {
		const parsedId = invitationDraftIdSchema.safeParse(req.params.id);
		const parsedBody = publishInvitationSchema.safeParse(req.body ?? {});
		if (!parsedId.success) return sendError(res, "Invitation was not found.", 404);
		if (!parsedBody.success) return sendError(res, "Public URL details are invalid.", 400, parsedBody.error.flatten());
		const ownerId = req.authSession?.user.id;
		if (!ownerId) return sendError(res, "Authentication is required.", 401);
		const invitation = await publishOwnedInvitation(ownerId, parsedId.data, parsedBody.data.slug);
		if (!invitation) return sendError(res, "Invitation was not found.", 404);
		const email = req.authSession?.user.email;
		if (email) void notifySafely("invitation_published", () => sendInvitationNotification(ownerId, email, invitation, "published"));
		return sendSuccess(res, "Invitation published.", invitation);
	} catch (error) { return next(error); }
};

export const unpublishDraft: RequestHandler = async (req, res, next) => {
	try {
		const parsedId = invitationDraftIdSchema.safeParse(req.params.id);
		if (!parsedId.success) return sendError(res, "Invitation was not found.", 404);
		const ownerId = req.authSession?.user.id;
		if (!ownerId) return sendError(res, "Authentication is required.", 401);
		const invitation = await unpublishOwnedInvitation(ownerId, parsedId.data);
		if (!invitation) return sendError(res, "Published invitation was not found.", 404);
		const email = req.authSession?.user.email;
		if (email) void notifySafely("invitation_unpublished", () => sendInvitationNotification(ownerId, email, invitation, "unpublished"));
		return sendSuccess(res, "Invitation unpublished. Its public URL is reserved for you.", invitation);
	} catch (error) { return next(error); }
};

export const changeInvitationSlug: RequestHandler = async (req, res, next) => {
	try {
		const parsedId = invitationDraftIdSchema.safeParse(req.params.id);
		const parsedBody = updateInvitationSlugSchema.safeParse(req.body);
		if (!parsedId.success) return sendError(res, "Invitation was not found.", 404);
		if (!parsedBody.success) return sendError(res, "Public URL details are invalid.", 400, parsedBody.error.flatten());
		const ownerId = req.authSession?.user.id;
		if (!ownerId) return sendError(res, "Authentication is required.", 401);
		const invitation = await updateOwnedInvitationSlug(ownerId, parsedId.data, parsedBody.data.slug);
		if (!invitation) return sendError(res, "Published invitation was not found.", 404);
		return sendSuccess(res, "Public URL updated.", invitation);
	} catch (error) { return next(error); }
};

export const createDraft: RequestHandler = async (req, res, next) => {
 try {
  const parsed = createInvitationDraftSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, "Draft details are invalid.", 400, parsed.error.flatten());
  const ownerId = req.authSession?.user.id;
  if (!ownerId) return sendError(res, "Authentication is required.", 401);
  const draft = await createInvitationDraft(ownerId, parsed.data);
  if (!draft) return sendError(res, "The selected template is not available.", 404);
  return sendSuccess(res, "Invitation draft saved.", draft, 201);
 } catch (error) { return next(error); }
};

export const getDraft: RequestHandler = async (req, res, next) => {
 try {
  const parsedId = invitationDraftIdSchema.safeParse(req.params.id);
  if (!parsedId.success) return sendError(res, "Draft was not found.", 404);
  const ownerId = req.authSession?.user.id;
  if (!ownerId) return sendError(res, "Authentication is required.", 401);
  const draft = await findOwnedInvitationDraft(ownerId, parsedId.data);
  if (!draft) return sendError(res, "Draft was not found.", 404);
  return sendSuccess(res, "Invitation draft retrieved.", draft);
 } catch (error) { return next(error); }
};

export const updateDraft: RequestHandler = async (req, res, next) => {
 try {
  const parsedId = invitationDraftIdSchema.safeParse(req.params.id);
  if (!parsedId.success) return sendError(res, "Draft was not found.", 404);
  const parsedBody = updateInvitationDraftSchema.safeParse(req.body);
  if (!parsedBody.success) return sendError(res, "Draft details are invalid.", 400, parsedBody.error.flatten());
  const ownerId = req.authSession?.user.id;
  if (!ownerId) return sendError(res, "Authentication is required.", 401);
  const draft = await updateOwnedInvitationDraft(ownerId, parsedId.data, parsedBody.data);
  if (!draft) return sendError(res, "Draft was not found.", 404);
  const email = req.authSession?.user.email;
  if (email && draft.status === "published") void notifySafely("invitation_updated", () => sendInvitationNotification(ownerId, email, draft, "updated"));
  return sendSuccess(res, "Invitation draft updated.", draft);
 } catch (error) { return next(error); }
};

export const duplicateDraft: RequestHandler = async (req, res, next) => {
 try {
  const parsedId = invitationDraftIdSchema.safeParse(req.params.id);
  if (!parsedId.success) return sendError(res, "Invitation was not found.", 404);
  const ownerId = req.authSession?.user.id;
  if (!ownerId) return sendError(res, "Authentication is required.", 401);
  const draft = await duplicateOwnedInvitation(ownerId, parsedId.data);
  if (!draft) return sendError(res, "Invitation was not found.", 404);
  return sendSuccess(res, "Invitation duplicated as a draft.", draft, 201);
 } catch (error) { return next(error); }
};

export const deleteDraft: RequestHandler = async (req, res, next) => {
 try {
  const parsedId = invitationDraftIdSchema.safeParse(req.params.id);
  if (!parsedId.success) return sendError(res, "Invitation was not found.", 404);
  const ownerId = req.authSession?.user.id;
  if (!ownerId) return sendError(res, "Authentication is required.", 401);
  if (!await deleteOwnedInvitation(ownerId, parsedId.data)) return sendError(res, "Invitation was not found.", 404);
  return sendSuccess(res, "Invitation deleted.", { id: parsedId.data });
 } catch (error) { return next(error); }
};
