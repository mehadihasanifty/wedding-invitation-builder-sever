import type { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { sendError, sendSuccess } from "../../shared/api-response.js";
import { emailService } from "../notifications/email.service.js";
import { adminSupportTicketQuerySchema, authenticatedTicketSchema, publicContactSchema, supportTicketIdSchema, supportTicketListQuerySchema, adminSupportTicketUpdateSchema } from "./support.validation.js";
import { createSupportTicket, listAdminSupportTickets, listOwnedSupportTickets, updateAdminSupportTicket } from "./support-ticket.service.js";
import type { AuthInstance } from "../auth/auth.js";

export const submitPublicContact: (auth: AuthInstance) => RequestHandler = (auth) => async (req, res, next) => {
 try {
  const parsed = publicContactSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, "Please check the support request and try again.", 400, parsed.error.flatten());
  if (parsed.data.website?.trim()) return sendSuccess(res, "Your support message was received.", { submitted: true, ticketId: null }, 202);
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  const ticket = await createSupportTicket({
   requesterId: session?.user.id ?? null,
   name: parsed.data.name,
   email: parsed.data.email,
   subject: parsed.data.subject,
   category: parsed.data.category,
   message: parsed.data.message,
  });
  return sendSuccess(res, "Your support request was submitted.", { submitted: true, ticketId: ticket.id }, 201);
 } catch (error) { return next(error); }
};

export const createAuthenticatedTicket: RequestHandler = async (req, res, next) => {
 try {
  const parsed = authenticatedTicketSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, "Please check the support request and try again.", 400, parsed.error.flatten());
  const user = req.authSession?.user;
  if (!user) return sendError(res, "Authentication is required.", 401);
  const ticket = await createSupportTicket({ requesterId: user.id, name: user.name, email: user.email, ...parsed.data });
  return sendSuccess(res, "Your support request was submitted.", ticket, 201);
 } catch (error) { return next(error); }
};

export const listMyTickets: RequestHandler = async (req, res, next) => {
 try {
  const parsed = supportTicketListQuerySchema.safeParse(req.query);
  if (!parsed.success) return sendError(res, "Support request filters are invalid.", 400, parsed.error.flatten());
  const userId = req.authSession?.user.id;
  if (!userId) return sendError(res, "Authentication is required.", 401);
  return sendSuccess(res, "Your support requests were retrieved.", await listOwnedSupportTickets(userId, parsed.data));
 } catch (error) { return next(error); }
};

export const listAdminTickets: RequestHandler = async (req, res, next) => {
 try {
  const parsed = adminSupportTicketQuerySchema.safeParse(req.query);
  if (!parsed.success) return sendError(res, "Support queue filters are invalid.", 400, parsed.error.flatten());
  return sendSuccess(res, "Support requests retrieved.", await listAdminSupportTickets(parsed.data));
 } catch (error) { return next(error); }
};

async function notifySupportRequester(ticket: { id: string; name: string; email: string; subject: string; adminResponse: string | null; adminRespondedAt: string | null }) {
 if (!ticket.adminResponse) return;
 try {
  await emailService.sendSupportResponse(ticket.email, ticket.name, ticket.subject, ticket.adminResponse, ticket.id, ticket.adminRespondedAt ?? new Date().toISOString());
 } catch (error) {
  console.warn("support.reply_email_failed", { ticketId: ticket.id, errorType: error instanceof Error ? error.name : "unknown" });
 }
}

export const updateAdminTicket: RequestHandler = async (req, res, next) => {
 try {
  const id = supportTicketIdSchema.safeParse(req.params.id);
  const parsed = adminSupportTicketUpdateSchema.safeParse(req.body);
  if (!id.success) return sendError(res, "Support request was not found.", 404);
  if (!parsed.success) return sendError(res, "Support response details are invalid.", 400, parsed.error.flatten());
  const adminId = req.authSession?.user.id;
  if (!adminId) return sendError(res, "Administrator access is required.", 403);
  const result = await updateAdminSupportTicket(id.data, adminId, parsed.data);
  if (!result) return sendError(res, "Support request was not found.", 404);
  if (result.responseChanged) void notifySupportRequester(result.ticket);
  return sendSuccess(res, "Support request updated.", result.ticket);
 } catch (error) { return next(error); }
};
