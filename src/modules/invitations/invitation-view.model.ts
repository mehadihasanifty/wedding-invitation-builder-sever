import { model, Schema, Types } from "mongoose";

export interface InvitationViewRecord {
	ownerId: string;
	invitationId: Types.ObjectId;
	visitorHash: string;
	day: string;
	views: number;
}

const invitationViewSchema = new Schema<InvitationViewRecord>({
	ownerId: { type: String, required: true, immutable: true },
	invitationId: { type: Schema.Types.ObjectId, required: true, immutable: true },
	visitorHash: { type: String, required: true, immutable: true, select: false },
	day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
	views: { type: Number, required: true, min: 1, default: 1 },
}, { timestamps: { createdAt: true, updatedAt: true }, strict: "throw" });

invitationViewSchema.index({ invitationId: 1, visitorHash: 1, day: 1 }, { unique: true, name: "one_view_counter_per_invitation_visitor_day" });
invitationViewSchema.index({ ownerId: 1, invitationId: 1, day: 1 }, { name: "owner_invitation_views_by_day" });

export const InvitationViewModel = model<InvitationViewRecord>("InvitationView", invitationViewSchema);
