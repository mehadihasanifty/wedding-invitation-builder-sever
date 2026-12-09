import multer from "multer";
import { Router, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import type { AuthInstance } from "../auth/auth.js";
import { createRequireAuth } from "../../middlewares/require-auth.js";
import { sendError } from "../../shared/api-response.js";
import { deleteMedia, storeUploadedMedia } from "./media.controller.js";

const parseUpload = multer({
 storage: multer.memoryStorage(),
 limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
}).single("file");
const uploadRateLimit = rateLimit({
 windowMs: 60_000,
 limit: 30,
 standardHeaders: true,
 legacyHeaders: false,
 handler: (_req, res) => sendError(res, "Too many uploads. Please wait a moment and retry.", 429),
});

const uploadRequest: RequestHandler = (req, res, next) => {
 parseUpload(req, res, (error: unknown) => {
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") return sendError(res, "Uploads cannot exceed 20 MB.", 413);
  if (error instanceof multer.MulterError) return sendError(res, "The upload request is invalid.", 400);
  if (error) return next(error);
  next();
 });
};

export function createMediaRouter(auth: AuthInstance) {
 const router = Router();
 router.use(createRequireAuth(auth));
 // Auth runs before Multer so unauthenticated clients cannot consume upload memory.
 router.post("/upload", uploadRateLimit, uploadRequest, storeUploadedMedia);
 router.delete("/:id", deleteMedia);
 return router;
}
