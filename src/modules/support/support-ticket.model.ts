import { model, Schema } from "mongoose";

export const SUPPORT_CATEGORIES = ["account", "invitation", "template", "media", "rsvp", "other"] as const;
export const SUPPORT_STATUSES = ["open", "in-progress", "resolved", "closed"] as const;

export interface SupportTicketRecord {
 requesterId?: string | null;
 name: string;
 email: string;
 subject: string;
 category: typeof SUPPORT_CATEGORIES[number];
 message: string;
 status: typeof SUPPORT_STATUSES[number];
 adminResponse?: string | null;
 adminRespondedBy?: string | null;
 adminRespondedAt?: Date | null;
 createdAt?: Date;
 updatedAt?: Date;
}

const supportTicketSchema = new Schema<SupportTicketRecord>({
 requesterId: { type: String, default: null, immutable: true },
 name: { type: String, required: true, trim: true, maxlength: 100 },
 email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
 subject: { type: String, required: true, trim: true, maxlength: 160 },
 category: { type: String, enum: SUPPORT_CATEGORIES, required: true },
 message: { type: String, required: true, trim: true, maxlength: 5000 },
 status: { type: String, enum: SUPPORT_STATUSES, required: true, default: "open" },
 adminResponse: { type: String, trim: true, maxlength: 5000, default: null },
 adminRespondedBy: { type: String, default: null },
 adminRespondedAt: { type: Date, default: null },
}, { timestamps: true, strict: "throw" });

supportTicketSchema.index({ requesterId: 1, updatedAt: -1 }, { name: "support_tickets_owner_recent", sparse: true });
supportTicketSchema.index({ status: 1, updatedAt: -1, _id: -1 }, { name: "support_tickets_admin_queue" });
supportTicketSchema.index({ email: 1, createdAt: -1 }, { name: "support_tickets_contact_recent" });

export const SupportTicketModel = model<SupportTicketRecord>("SupportTicket", supportTicketSchema);
