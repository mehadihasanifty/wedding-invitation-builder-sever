import { model, Schema, Types } from "mongoose";

export interface GuestResponseRecord {
	ownerId: string;
	invitationId: Types.ObjectId;
	guestName: string;
	normalizedGuestName: string;
	response: "attending" | "declined";
	attendeeCount: number;
	message: string;
	createdAt?: Date;
}

const guestResponseSchema = new Schema<GuestResponseRecord>({
	ownerId: { type: String, required: true, immutable: true },
	invitationId: { type: Schema.Types.ObjectId, required: true, immutable: true },
	guestName: { type: String, required: true, trim: true, maxlength: 100 },
	normalizedGuestName: { type: String, required: true, immutable: true },
	response: { type: String, required: true, enum: ["attending", "declined"] },
	attendeeCount: { type: Number, required: true, min: 0, max: 10 },
	message: { type: String, trim: true, maxlength: 500, default: "" },
}, { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" });

guestResponseSchema.index({ invitationId: 1, normalizedGuestName: 1 }, { unique: true, name: "one_rsvp_per_invitation_and_name" });
guestResponseSchema.index({ ownerId: 1, invitationId: 1, createdAt: -1 }, { name: "owner_guest_responses_recent" });

export const GuestResponseModel = model<GuestResponseRecord>("GuestResponse", guestResponseSchema);
