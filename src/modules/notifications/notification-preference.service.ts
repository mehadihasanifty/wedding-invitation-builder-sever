import { NotificationPreferenceModel } from "./notification-preference.model.js";

export const defaultNotificationPreferences = { invitationEmailsEnabled: true, rsvpEmailsEnabled: true } as const;

export async function getNotificationPreferences(userId: string) {
	const current = await NotificationPreferenceModel.findOne({ userId }).lean();
	return { ...defaultNotificationPreferences, ...(current ? { invitationEmailsEnabled: current.invitationEmailsEnabled, rsvpEmailsEnabled: current.rsvpEmailsEnabled } : {}) };
}

export async function updateNotificationPreferences(userId: string, update: { invitationEmailsEnabled?: boolean; rsvpEmailsEnabled?: boolean }) {
	const current = await NotificationPreferenceModel.findOneAndUpdate({ userId }, { $set: update, $setOnInsert: { userId } }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }).lean();
	return { ...defaultNotificationPreferences, invitationEmailsEnabled: current.invitationEmailsEnabled, rsvpEmailsEnabled: current.rsvpEmailsEnabled };
}
