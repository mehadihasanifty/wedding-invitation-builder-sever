import { z } from "zod";
import { SUPPORT_CATEGORIES, SUPPORT_STATUSES } from "./support-ticket.model.js";

const subject = z.string().trim().min(4).max(160);
const message = z.string().trim().min(15).max(5000);
const category = z.enum(SUPPORT_CATEGORIES).default("other");

export const publicContactSchema = z.object({
 name: z.string().trim().min(2).max(100),
 email: z.string().trim().email().max(254),
 subject,
 category,
 message,
 website: z.string().max(200).optional(),
}).strict();

export const authenticatedTicketSchema = z.object({ subject, category, message }).strict();

export const supportTicketIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

export const supportTicketListQuerySchema = z.object({
 q: z.string().trim().max(100).optional().transform((value) => value || undefined),
 page: z.coerce.number().int().min(1).max(10_000).default(1),
 limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

export const adminSupportTicketQuerySchema = z.object({
 q: z.string().trim().max(100).optional().transform((value) => value || undefined),
 status: z.enum(["all", ...SUPPORT_STATUSES]).default("all"),
 page: z.coerce.number().int().min(1).max(10_000).default(1),
 limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

export const adminSupportTicketUpdateSchema = z.object({
 status: z.enum(SUPPORT_STATUSES).optional(),
 response: z.string().trim().min(10).max(5000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide a status change or a response.");

export type SupportTicketListQuery = z.infer<typeof supportTicketListQuerySchema>;
export type AdminSupportTicketQuery = z.infer<typeof adminSupportTicketQuerySchema>;
