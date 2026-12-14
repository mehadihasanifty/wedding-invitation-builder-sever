import { Router } from "express";
import rateLimit from "express-rate-limit";
import type { RequestHandler } from "express";
import type { AuthInstance } from "../auth/auth.js";
import { createAuthenticatedTicket, listMyTickets, submitPublicContact } from "./support.controller.js";

function createPublicContactLimit() { return rateLimit({
 windowMs: 15 * 60_000,
 limit: 5,
 standardHeaders: true,
 legacyHeaders: false,
 handler: (_req, res) => res.status(429).json({ success: false, message: "Too many support requests. Please wait before trying again.", meta: { timestamp: new Date().toISOString() } }),
}); }

function createAccountTicketLimit() { return rateLimit({
 windowMs: 15 * 60_000,
 limit: 8,
 standardHeaders: true,
 legacyHeaders: false,
 handler: (_req, res) => res.status(429).json({ success: false, message: "Too many support requests. Please wait before trying again.", meta: { timestamp: new Date().toISOString() } }),
}); }

export function createSupportRouter(auth: AuthInstance, requireAuth: RequestHandler) {
 const router = Router();
 const publicContactLimit = createPublicContactLimit();
 const accountTicketLimit = createAccountTicketLimit();
 router.post("/contact", publicContactLimit, submitPublicContact(auth));
 router.get("/tickets", requireAuth, listMyTickets);
 router.post("/tickets", requireAuth, accountTicketLimit, createAuthenticatedTicket);
 return router;
}
