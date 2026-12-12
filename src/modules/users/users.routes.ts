import { Router } from "express";
import { z } from "zod";
import { fromNodeHeaders } from "better-auth/node";
import type { AuthInstance } from "../auth/auth.js";
import { sendError, sendSuccess } from "../../shared/api-response.js";
import { getNotificationPreferences, updateNotificationPreferences } from "../notifications/notification-preference.service.js";
import { emailConfigured } from "../notifications/email.service.js";
import { cancelAccountDeletionRequest, getAccountDeletionRequest, requestAccountDeletion } from "./account-deletion.service.js";

const notificationPreferenceSchema = z.object({ invitationEmailsEnabled: z.boolean().optional(), rsvpEmailsEnabled: z.boolean().optional() }).strict().refine((value) => Object.keys(value).length > 0, "At least one notification preference is required.");

const profileSchema = z.object({
 name: z.string().trim().min(1).max(100),
 image: z.union([z.string().url().max(2048), z.null()]).optional(),
}).strict();

export function createUsersRouter(auth: AuthInstance, requireAuth: import("express").RequestHandler) {
 const router = Router();
 router.use(requireAuth);
 router.get("/me/deletion-request", async (req, res, next) => {
  try {
   const userId = req.authSession?.user.id;
   if (!userId) return sendError(res, "Authentication is required.", 401);
   return sendSuccess(res, "Account deletion request retrieved.", await getAccountDeletionRequest(userId));
  } catch (error) { return next(error); }
 });
 router.post("/me/deletion-request", async (req, res, next) => {
  try {
   const userId = req.authSession?.user.id;
   if (!userId) return sendError(res, "Authentication is required.", 401);
   const deletionRequest = await requestAccountDeletion(userId);
   if (!deletionRequest) throw new Error("The account deletion request could not be stored.");
   return sendSuccess(res, "Account deletion request submitted for administrator review.", { status: deletionRequest.status, requestedAt: deletionRequest.requestedAt.toISOString() }, 202);
  } catch (error) { return next(error); }
 });
 router.delete("/me/deletion-request", async (req, res, next) => {
  try {
   const userId = req.authSession?.user.id;
   if (!userId) return sendError(res, "Authentication is required.", 401);
   if (!await cancelAccountDeletionRequest(userId)) return sendError(res, "No pending account deletion request was found.", 404);
   return sendSuccess(res, "Account deletion request cancelled.", { cancelled: true });
  } catch (error) { return next(error); }
 });
 router.get("/me/notifications", async (req, res, next) => {
  try {
   const userId = req.authSession?.user.id;
   if (!userId) return sendError(res, "Authentication is required.", 401);
   return sendSuccess(res, "Notification preferences retrieved.", { ...(await getNotificationPreferences(userId)), emailConfigured });
  } catch (error) { return next(error); }
 });
 router.patch("/me/notifications", async (req, res, next) => {
  try {
   const parsed = notificationPreferenceSchema.safeParse(req.body);
   if (!parsed.success) return sendError(res, "Notification preferences are invalid.", 400, parsed.error.flatten());
   const userId = req.authSession?.user.id;
   if (!userId) return sendError(res, "Authentication is required.", 401);
   return sendSuccess(res, "Notification preferences saved.", { ...(await updateNotificationPreferences(userId, parsed.data)), emailConfigured });
  } catch (error) { return next(error); }
 });
 router.get("/me", (req, res) => {
  const user = req.authSession?.user;
  if (!user) return sendError(res, "Authentication is required.", 401);
  return sendSuccess(res, "Profile retrieved.", { id: user.id, name: user.name, email: user.email, image: user.image ?? null, emailVerified: user.emailVerified });
 });
 router.patch("/me", async (req, res, next) => {
  try {
   const parsed = profileSchema.safeParse(req.body);
   if (!parsed.success) return sendError(res, "Profile details are invalid.", 400, parsed.error.flatten());
   await auth.api.updateUser({ headers: fromNodeHeaders(req.headers), body: parsed.data });
   const updatedSession = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
   const user = updatedSession?.user;
   if (!user) return sendError(res, "Session expired. Please sign in again.", 401);
   return sendSuccess(res, "Profile updated.", { id: user.id, name: user.name, email: user.email, image: user.image ?? null, emailVerified: user.emailVerified });
  } catch (error) { return next(error); }
 });
 return router;
}
