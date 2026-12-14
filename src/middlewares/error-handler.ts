import type { ErrorRequestHandler, RequestHandler } from "express";
import { sendError } from "../shared/api-response.js";
import { logEvent } from "../shared/logger.js";
export const notFoundHandler: RequestHandler = (req, res) => {
	logEvent("warn", "http.route_not_found", { requestId: req.requestId, method: req.method, route: req.baseUrl || "unmatched", status: 404 });
	sendError(res, "Route not found.", 404);
};
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
 if (res.headersSent) return;
 const duplicateKey = typeof error === "object" && error !== null && "code" in error && error.code === 11000;
 const status = duplicateKey ? 409 : typeof error?.status === "number" && error.status >= 400 && error.status < 600 ? error.status : 500;
 const message = duplicateKey ? "A record with that identifier already exists." : status >= 500 && process.env.NODE_ENV === "production" ? "An unexpected server error occurred." : error instanceof Error ? error.message : "An unexpected server error occurred.";
	const details = status < 500 && typeof error === "object" && error !== null && "details" in error ? error.details : undefined;
	const fields = {
		requestId: req.requestId,
		method: req.method,
		route: `${req.baseUrl || ""}${req.route?.path || ""}` || "unmatched",
		status,
		errorType: error instanceof Error ? error.name : "UnknownError",
		errorCode: typeof error === "object" && error !== null && "code" in error && (typeof error.code === "string" || typeof error.code === "number") ? String(error.code) : undefined,
	};
	logEvent(status >= 500 ? "error" : "warn", status >= 500 ? "http.request_failed" : "http.request_rejected", fields);
 sendError(res, message, status, details);
};
