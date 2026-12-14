import { Router } from "express";
import type { RequestHandler } from "express";
import { isDatabaseConnected } from "../../config/database.js";
import { sendSuccess } from "../../shared/api-response.js";
export const healthRouter = Router();
const readiness: RequestHandler = (_req, res) => {
 const connected = isDatabaseConnected();
 sendSuccess(res, connected ? "Service is healthy." : "Service is starting or database is unavailable.", {
  status: connected ? "ok" : "degraded",
  database: connected ? "connected" : "disconnected",
  timestamp: new Date().toISOString(),
 }, connected ? 200 : 503);
};
healthRouter.get("/live", (_req, res) => sendSuccess(res, "Process is alive.", { status: "ok", timestamp: new Date().toISOString() }));
healthRouter.get("/ready", readiness);
healthRouter.get("/", readiness);
