import type { AuthInstance } from "../auth/auth.js";
import { GuestResponseModel } from "../invitations/guest-response.model.js";
import { InvitationDraftModel } from "../invitations/invitation.model.js";
import { InvitationViewModel } from "../invitations/invitation-view.model.js";
import { MediaAssetModel } from "../media/media.model.js";
import { deleteOwnedMedia } from "../media/media.service.js";
import { NotificationPreferenceModel } from "../notifications/notification-preference.model.js";
import { AccountDeletionRequestModel } from "./account-deletion-request.model.js";

export async function requestAccountDeletion(userId: string) {
	try {
		return await AccountDeletionRequestModel.findOneAndUpdate(
			{ userId },
			{ $setOnInsert: { userId, status: "pending", requestedAt: new Date() } },
			{ upsert: true, new: true, runValidators: true },
		).select("status requestedAt").lean();
	} catch (error) {
		if (!(typeof error === "object" && error !== null && "code" in error && error.code === 11000)) throw error;
		return AccountDeletionRequestModel.findOne({ userId }).select("status requestedAt").lean();
	}
}

export async function cancelAccountDeletionRequest(userId: string) {
	const result = await AccountDeletionRequestModel.deleteOne({ userId, status: "pending" });
	return result.deletedCount === 1;
}

export async function getAccountDeletionRequest(userId: string) {
	await releaseStaleDeletionClaims();
	const request = await AccountDeletionRequestModel.findOne({ userId, status: { $in: ["pending", "processing"] } }).select("status requestedAt").lean();
	return request ? { status: request.status, requestedAt: request.requestedAt.toISOString() } : null;
}

export async function listAccountDeletionRequests(auth: AuthInstance) {
	await releaseStaleDeletionClaims();
	const requests = await AccountDeletionRequestModel.find({ status: { $in: ["pending", "processing"] } }).sort({ requestedAt: 1 }).limit(100).lean();
	const context = await auth.$context;
	return Promise.all(requests.map(async (request) => {
		const user = await context.internalAdapter.findUserById(request.userId);
		return { userId: request.userId, name: user?.name ?? "Unavailable account", email: user?.email ?? null, status: request.status, requestedAt: request.requestedAt.toISOString() };
	}));
}

export async function processAccountDeletionRequest(auth: AuthInstance, headers: HeadersInit, userId: string) {
	const now = new Date();
	const staleCutoff = new Date(now.getTime() - 30 * 60_000);
	const claim = await AccountDeletionRequestModel.findOneAndUpdate({
		userId,
		$or: [{ status: "pending" }, { status: "processing", processingAt: { $lt: staleCutoff } }],
	}, { $set: { status: "processing", processingAt: now } }, { new: true });
	if (!claim) return false;

	try {
		// Remove access first so the account cannot create more data while the requested purge is in progress.
		const context = await auth.$context;
		if (await context.internalAdapter.findUserById(userId)) await auth.api.removeUser({ headers, body: { userId } });
		await InvitationDraftModel.updateMany({ ownerId: userId, status: "published" }, { $set: { status: "draft", publishedAt: null } });

		// A Cloudinary error leaves the request pending so an administrator can retry the remaining cleanup.
		const media = await MediaAssetModel.find({ ownerId: userId }).select("_id").lean();
		for (const asset of media) {
			if (!await deleteOwnedMedia(userId, asset._id.toString())) {
				throw Object.assign(new Error("An account media asset could not be confirmed as deleted. Retry the request."), { status: 502 });
			}
		}

		await Promise.all([
			InvitationDraftModel.deleteMany({ ownerId: userId }),
			GuestResponseModel.deleteMany({ ownerId: userId }),
			InvitationViewModel.deleteMany({ ownerId: userId }),
			NotificationPreferenceModel.deleteOne({ userId }),
		]);
		await AccountDeletionRequestModel.deleteOne({ userId, status: "processing" });
		return true;
	} catch (error) {
		await AccountDeletionRequestModel.updateOne({ userId, status: "processing" }, { $set: { status: "pending" }, $unset: { processingAt: 1 } });
		throw error;
	}
}

async function releaseStaleDeletionClaims() {
	const staleCutoff = new Date(Date.now() - 30 * 60_000);
	await AccountDeletionRequestModel.updateMany({ status: "processing", processingAt: { $lt: staleCutoff } }, { $set: { status: "pending" }, $unset: { processingAt: 1 } });
}
