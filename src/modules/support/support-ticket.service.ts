import type mongoose from "mongoose";
import { Types } from "mongoose";
import { SupportTicketModel, type SupportTicketRecord } from "./support-ticket.model.js";
import type { AdminSupportTicketQuery, SupportTicketListQuery } from "./support.validation.js";

function escapeRegex(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

export function buildOwnedSupportTicketFilter(requesterId: string): mongoose.QueryFilter<SupportTicketRecord> {
 return { requesterId };
}

export function buildAdminSupportTicketFilter(query: AdminSupportTicketQuery): mongoose.QueryFilter<SupportTicketRecord> {
 const filter: mongoose.QueryFilter<SupportTicketRecord> = query.status === "all" ? {} : { status: query.status };
 if (query.q) {
  const expression = new RegExp(escapeRegex(query.q), "i");
  filter.$or = [{ subject: expression }, { email: expression }, { name: expression }];
 }
 return filter;
}

function ticketView(ticket: SupportTicketRecord & { _id: Types.ObjectId }) {
 return {
  id: ticket._id.toString(), name: ticket.name, email: ticket.email, subject: ticket.subject,
  category: ticket.category, message: ticket.message, status: ticket.status,
  adminResponse: ticket.adminResponse ?? null,
  adminRespondedAt: ticket.adminRespondedAt?.toISOString() ?? null,
  createdAt: ticket.createdAt?.toISOString() ?? "",
  updatedAt: ticket.updatedAt?.toISOString() ?? "",
 };
}

export async function createSupportTicket(input: Pick<SupportTicketRecord, "name" | "email" | "subject" | "category" | "message"> & { requesterId?: string | null }) {
 const record = await SupportTicketModel.create({ ...input, email: input.email.toLowerCase(), status: "open" });
 return ticketView(record);
}

export async function listOwnedSupportTickets(requesterId: string, query: SupportTicketListQuery) {
 const filter = buildOwnedSupportTicketFilter(requesterId);
 const [records, total] = await Promise.all([
  SupportTicketModel.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
  SupportTicketModel.countDocuments(filter),
 ]);
 return {
  tickets: records.map((record) => ticketView(record as SupportTicketRecord & { _id: Types.ObjectId })),
  pagination: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
 };
}

export async function listAdminSupportTickets(query: AdminSupportTicketQuery) {
 const filter = buildAdminSupportTicketFilter(query);
 const [records, total] = await Promise.all([
  SupportTicketModel.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
  SupportTicketModel.countDocuments(filter),
 ]);
 return {
  tickets: records.map((record) => ticketView(record as SupportTicketRecord & { _id: Types.ObjectId })),
  pagination: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
 };
}

export async function updateAdminSupportTicket(id: string, adminId: string, update: { status?: SupportTicketRecord["status"]; response?: string }) {
 const current = await SupportTicketModel.findById(new Types.ObjectId(id)).lean();
 if (!current) return null;
 const responseChanged = Boolean(update.response && update.response !== current.adminResponse);
 const set: Record<string, unknown> = {};
 if (update.status) set.status = update.status;
 if (responseChanged && update.response) {
  set.adminResponse = update.response;
  set.adminRespondedBy = adminId;
  set.adminRespondedAt = new Date();
 }
 const ticket = await SupportTicketModel.findByIdAndUpdate(new Types.ObjectId(id), { $set: set }, { new: true, runValidators: true }).lean();
 return ticket ? { ticket: ticketView(ticket as SupportTicketRecord & { _id: Types.ObjectId }), responseChanged } : null;
}
