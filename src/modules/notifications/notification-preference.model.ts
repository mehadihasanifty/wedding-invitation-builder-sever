import { model, Schema } from "mongoose";

export interface NotificationPreferenceRecord { userId: string; invitationEmailsEnabled: boolean; rsvpEmailsEnabled: boolean }
const notificationPreferenceSchema = new Schema<NotificationPreferenceRecord>({
	userId: { type: String, required: true, immutable: true },
	invitationEmailsEnabled: { type: Boolean, default: true },
	rsvpEmailsEnabled: { type: Boolean, default: true },
}, { timestamps: true, strict: "throw" });
notificationPreferenceSchema.index({ userId: 1 }, { unique: true, name: "notification_preference_user_unique" });
export const NotificationPreferenceModel = model<NotificationPreferenceRecord>("NotificationPreference", notificationPreferenceSchema);
