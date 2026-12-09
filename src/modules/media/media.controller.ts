import type { RequestHandler } from "express";
import { sendError, sendSuccess } from "../../shared/api-response.js";
import { deleteOwnedMedia, uploadMediaForOwner } from "./media.service.js";
import { mediaAssetIdSchema, mediaPurposeSchema } from "./media.validation.js";

export const storeUploadedMedia: RequestHandler = async (req, res, next) => {
 try {
  const purpose = mediaPurposeSchema.safeParse(req.query.purpose);
  if (!purpose.success) return sendError(res, "Upload purpose is invalid.", 400, purpose.error.flatten());
  if (!req.file) return sendError(res, "Choose a file to upload.", 400);
  const ownerId = req.authSession?.user.id;
  if (!ownerId) return sendError(res, "Authentication is required.", 401);
  return sendSuccess(res, "Media uploaded and saved.", await uploadMediaForOwner(ownerId, purpose.data, req.file), 201);
 } catch (error) { return next(error); }
};

export const deleteMedia: RequestHandler = async (req, res, next) => {
 try {
  const parsed = mediaAssetIdSchema.safeParse(req.params.id);
  if (!parsed.success) return sendError(res, "Media asset was not found.", 404);
  const ownerId = req.authSession?.user.id;
  if (!ownerId) return sendError(res, "Authentication is required.", 401);
  if (!await deleteOwnedMedia(ownerId, parsed.data)) return sendError(res, "Media asset was not found.", 404);
  return sendSuccess(res, "Media asset deleted.", { id: parsed.data });
 } catch (error) { return next(error); }
};
