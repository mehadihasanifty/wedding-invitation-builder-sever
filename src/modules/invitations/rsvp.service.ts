import { createHash } from "node:crypto";
import mongoose, { Types } from "mongoose";
import { InvitationDraftModel, type InvitationDraftRecord } from "./invitation.model.js";
import { GuestResponseModel, type GuestResponseRecord } from "./guest-response.model.js";
import { InvitationViewModel } from "./invitation-view.model.js";
import type { GuestListQuery, RsvpSubmission } from "./invitation.validation.js";

export function buildOwnedRsvpInvitationFilter(ownerId: string, invitationId: string): mongoose.QueryFilter<InvitationDraftRecord> {
	return { _id: invitationId, ownerId, status: { $in: ["draft", "published"] } };
}

function missingInvitationError() { return Object.assign(new Error("Invitation was not found."), { status: 404 }); }
function duplicateResponseError() { return Object.assign(new Error("A response has already been submitted with this guest name."), { status: 409 }); }

export async function submitPublicRsvp(slug: string, submission: RsvpSubmission) {
	const invitation = await InvitationDraftModel.findOne({ publicSlug: slug, status: "published", moderationStatus: { $ne: "restricted" }, rsvpEnabled: true }).select("_id ownerId data.bride data.groom").lean();
	if (!invitation) return null;
	const normalizedGuestName = submission.guestName.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
	try {
		const response = await GuestResponseModel.create({
			ownerId: invitation.ownerId,
			invitationId: invitation._id,
			guestName: submission.guestName,
			normalizedGuestName,
			response: submission.response,
			attendeeCount: submission.attendeeCount,
			message: submission.message,
		});
		const bride = invitation.data.bride.preferredName || invitation.data.bride.firstName;
		const groom = invitation.data.groom.preferredName || invitation.data.groom.firstName;
		return { submitted: true, responseId: response._id.toString(), ownerId: invitation.ownerId, coupleName: [bride, groom].filter(Boolean).join(" & ") || "your wedding" } as const;
	} catch (error) {
		if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) throw duplicateResponseError();
		throw error;
	}
}

export async function recordPublicInvitationView(slug: string, visitorId: string, now = new Date()) {
	const invitation = await InvitationDraftModel.findOne({ publicSlug: slug, status: "published", moderationStatus: { $ne: "restricted" } }).select("_id ownerId").lean();
	if (!invitation) return false;
	const visitorHash = createHash("sha256").update(visitorId).digest("hex");
	const day = now.toISOString().slice(0, 10);
	try {
		await InvitationViewModel.updateOne(
			{ invitationId: invitation._id, visitorHash, day },
			{ $setOnInsert: { ownerId: invitation.ownerId }, $inc: { views: 1 } },
			{ upsert: true, runValidators: true },
		);
	} catch (error) {
		if (!(typeof error === "object" && error !== null && "code" in error && error.code === 11000)) throw error;
		await InvitationViewModel.updateOne({ invitationId: invitation._id, visitorHash, day }, { $inc: { views: 1 } });
	}
	return true;
}

async function findOwnedInvitation(ownerId: string, invitationId: string) {
	const invitation = await InvitationDraftModel.findOne(buildOwnedRsvpInvitationFilter(ownerId, invitationId)).select("_id ownerId").lean();
	if (!invitation) throw missingInvitationError();
	return invitation;
}

function buildGuestListFilter(ownerId: string, invitationId: Types.ObjectId, query: GuestListQuery): mongoose.QueryFilter<GuestResponseRecord> {
	const filter: mongoose.QueryFilter<GuestResponseRecord> = { ownerId, invitationId };
	if (query.status !== "all") filter.response = query.status;
	if (query.q) filter.guestName = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
	return filter;
}

export async function listOwnedGuestResponses(ownerId: string, invitationId: string, query: GuestListQuery) {
	const invitation = await findOwnedInvitation(ownerId, invitationId);
	const filter = buildGuestListFilter(ownerId, invitation._id, query);
	const [responses, total, counts] = await Promise.all([
		GuestResponseModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).select("guestName response attendeeCount message createdAt").lean(),
		GuestResponseModel.countDocuments(filter),
		GuestResponseModel.aggregate([
			{ $match: { ownerId, invitationId: invitation._id } },
			{ $group: { _id: "$response", responses: { $sum: 1 }, attendees: { $sum: "$attendeeCount" } } },
		]),
	]);
	const attending = counts.find((count) => count._id === "attending");
	const declined = counts.find((count) => count._id === "declined");
	const pages = Math.ceil(total / query.limit);
	return {
		responses: responses.map((response) => ({ id: response._id.toString(), guestName: response.guestName, response: response.response, attendeeCount: response.attendeeCount, message: response.message, createdAt: response.createdAt?.toISOString() ?? "" })),
		pagination: { page: query.page, limit: query.limit, total, pages, hasNextPage: query.page < pages, hasPreviousPage: query.page > 1 && pages > 0 },
		summary: { attending: attending?.responses ?? 0, declined: declined?.responses ?? 0, totalResponses: (attending?.responses ?? 0) + (declined?.responses ?? 0), totalAttendees: attending?.attendees ?? 0 },
	};
}

export async function exportOwnedGuestResponses(ownerId: string, invitationId: string) {
	const invitation = await findOwnedInvitation(ownerId, invitationId);
	const filter = { ownerId, invitationId: invitation._id };
	const [responses, total] = await Promise.all([
		GuestResponseModel.find(filter).sort({ createdAt: 1, _id: 1 }).limit(10_000).select("guestName response attendeeCount message createdAt").lean(),
		GuestResponseModel.countDocuments(filter),
	]);
	return { responses, truncated: total > responses.length };
}

export async function getOwnedInvitationAnalytics(ownerId: string, invitationId: string, now = new Date()) {
	const invitation = await findOwnedInvitation(ownerId, invitationId);
	const from = new Date(now);
	from.setUTCDate(from.getUTCDate() - 29);
	from.setUTCHours(0, 0, 0, 0);
	const [viewSummary, visitorSummary, dailyViews, guestSummary, dailyGuests] = await Promise.all([
		InvitationViewModel.aggregate([
			{ $match: { ownerId, invitationId: invitation._id } },
			{ $group: { _id: null, totalViews: { $sum: "$views" } } },
		]),
		InvitationViewModel.aggregate([
			{ $match: { ownerId, invitationId: invitation._id } },
		{ $group: { _id: "$visitorHash" } },
		{ $count: "uniqueVisits" },
		]),
		InvitationViewModel.aggregate([
			{ $match: { ownerId, invitationId: invitation._id, day: { $gte: from.toISOString().slice(0, 10) } } },
			{ $group: { _id: "$day", views: { $sum: "$views" }, visitors: { $sum: 1 } } },
			{ $sort: { _id: 1 } },
		]),
		GuestResponseModel.aggregate([
			{ $match: { ownerId, invitationId: invitation._id } },
			{ $group: { _id: "$response", responses: { $sum: 1 }, attendees: { $sum: "$attendeeCount" } } },
		]),
		GuestResponseModel.aggregate([
			{ $match: { ownerId, invitationId: invitation._id, createdAt: { $gte: from } } },
			{ $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } }, responses: { $sum: 1 }, attendees: { $sum: "$attendeeCount" } } },
			{ $sort: { _id: 1 } },
		]),
	]);
	const attending = guestSummary.find((item) => item._id === "attending");
	const declined = guestSummary.find((item) => item._id === "declined");
	const activity = new Map<string, { date: string; views: number; uniqueVisits: number; responses: number; attendees: number }>();
	for (let index = 0; index < 30; index += 1) {
		const day = new Date(from);
		day.setUTCDate(day.getUTCDate() + index);
		const date = day.toISOString().slice(0, 10);
		activity.set(date, { date, views: 0, uniqueVisits: 0, responses: 0, attendees: 0 });
	}
	for (const view of dailyViews) {
		const day = activity.get(view._id);
		if (day) { day.views = view.views; day.uniqueVisits = view.visitors; }
	}
	for (const guest of dailyGuests) {
		const day = activity.get(guest._id);
		if (day) { day.responses = guest.responses; day.attendees = guest.attendees; }
	}
	return {
		views: viewSummary[0]?.totalViews ?? 0,
		uniqueVisits: visitorSummary[0]?.uniqueVisits ?? 0,
		rsvp: { totalResponses: (attending?.responses ?? 0) + (declined?.responses ?? 0), attending: attending?.responses ?? 0, declined: declined?.responses ?? 0, attendees: attending?.attendees ?? 0 },
		activity: [...activity.values()],
		uniqueVisitsNote: "Approximate browser sessions. A random session identifier is hashed before storage; IP addresses are not stored.",
	};
}
