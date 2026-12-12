import { Router } from "express";
import rateLimit from "express-rate-limit";
import type { AuthInstance } from "../auth/auth.js";
import { createRequireAuth } from "../../middlewares/require-auth.js";
import { sendError } from "../../shared/api-response.js";
import { changeInvitationSlug, createDraft, deleteDraft, duplicateDraft, exportGuestResponses, getDraft, getPublicInvitation, getPublicInvitationSitemap, invitationAnalytics, listDrafts, listGuestResponses, publishDraft, setRsvpSettings, submitRsvp, trackPublicView, unpublishDraft, updateDraft } from "./invitation.controller.js";

const publicRsvpRateLimit = rateLimit({
	windowMs: 15 * 60_000,
	limit: 5,
	standardHeaders: true,
	legacyHeaders: false,
	handler: (_req, res) => sendError(res, "Too many RSVP attempts. Please wait before trying again.", 429),
});

const publicViewRateLimit = rateLimit({
	windowMs: 60 * 60_000,
	limit: 120,
	standardHeaders: true,
	legacyHeaders: false,
	handler: (_req, res) => sendError(res, "View tracking is temporarily limited.", 429),
});

export function createInvitationRouter(auth: AuthInstance) {
 const router = Router();
	router.get("/public/sitemap", getPublicInvitationSitemap);
	router.get("/public/:slug", getPublicInvitation);
	router.post("/public/:slug/rsvp", publicRsvpRateLimit, submitRsvp(auth));
	router.post("/public/:slug/views", publicViewRateLimit, trackPublicView);
 router.use(createRequireAuth(auth));
 router.get("/drafts", listDrafts);
 router.post("/drafts", createDraft);
 router.post("/drafts/:id/duplicate", duplicateDraft);
	router.post("/drafts/:id/publish", publishDraft);
	router.post("/drafts/:id/unpublish", unpublishDraft);
	router.patch("/drafts/:id/slug", changeInvitationSlug);
	router.put("/drafts/:id/rsvp", setRsvpSettings);
	router.get("/drafts/:id/guests/export", exportGuestResponses);
	router.get("/drafts/:id/guests", listGuestResponses);
	router.get("/drafts/:id/analytics", invitationAnalytics);
 router.delete("/drafts/:id", deleteDraft);
 router.get("/drafts/:id", getDraft);
 router.put("/drafts/:id", updateDraft);
 return router;
}
