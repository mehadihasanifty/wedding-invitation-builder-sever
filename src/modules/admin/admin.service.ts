import type { AuthInstance } from "../auth/auth.js";
import { GuestResponseModel } from "../invitations/guest-response.model.js";
import { InvitationDraftModel } from "../invitations/invitation.model.js";
import { InvitationViewModel } from "../invitations/invitation-view.model.js";
import { TemplateModel } from "../templates/template.model.js";
import { MediaAssetModel } from "../media/media.model.js";
import { Types } from "mongoose";
import type { AdminUserQuery } from "./admin.types.js";

export async function getPlatformOverview(auth: AuthInstance, headers: HeadersInit) {
  const [userResult, templates, publishedTemplates, invitations, publishedInvitations, guestResponses, invitationViews, mediaAssets] = await Promise.all([
    auth.api.listUsers({ headers, query: { limit: 1, offset: 0 } }),
    TemplateModel.countDocuments(), TemplateModel.countDocuments({ status: "published" }),
    InvitationDraftModel.countDocuments(), InvitationDraftModel.countDocuments({ status: "published" }),
    GuestResponseModel.countDocuments(), InvitationViewModel.aggregate([{ $group: { _id: null, views: { $sum: "$views" } } }]),
    MediaAssetModel.countDocuments(),
  ]);
  return {
    users: userResult.total,
    templates: { total: templates, published: publishedTemplates },
    invitations: { total: invitations, published: publishedInvitations },
    guestResponses,
    invitationViews: invitationViews[0]?.views ?? 0,
    mediaAssets,
  };
}

export async function listPlatformUsers(auth: AuthInstance, headers: HeadersInit, query: AdminUserQuery) {
  const result = await auth.api.listUsers({
    headers,
    query: {
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
      ...(query.q ? { searchValue: query.q, searchField: "email", searchOperator: "contains" } : {}),
      sortBy: "createdAt",
      sortDirection: "desc",
    },
  });
  return {
    users: result.users.map((user) => ({ id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified, createdAt: user.createdAt, role: user.role ?? "user", banned: user.banned ?? false, banReason: user.banReason ?? null, banExpires: user.banExpires ?? null })),
    pagination: { page: query.page, limit: query.limit, total: result.total, pages: Math.ceil(result.total / query.limit) },
  };
}

export async function listPlatformTemplates(query: AdminUserQuery) {
  const filter = query.q ? { $or: [{ name: { $regex: escapeRegex(query.q), $options: "i" } }, { slug: { $regex: escapeRegex(query.q), $options: "i" } }] } : {};
  const [templates, total] = await Promise.all([
    TemplateModel.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    TemplateModel.countDocuments(filter),
  ]);
  return {
    templates: templates.map((template) => ({
      id: template._id.toString(), name: template.name, slug: template.slug, description: template.description,
      category: template.category, styles: template.styles, colors: template.colors, tags: template.tags,
      previewImageUrl: template.previewImageUrl, previewSections: template.previewSections,
      designInfo: template.designInfo, supportedCustomization: template.supportedCustomization,
      renderDefinition: template.renderDefinition, status: template.status, updatedAt: template.updatedAt,
    })),
    pagination: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
  };
}

export async function createPlatformTemplate(input: Record<string, unknown>) {
  return TemplateModel.create(input);
}

export async function updatePlatformTemplate(id: string, input: Record<string, unknown>) {
  return TemplateModel.findByIdAndUpdate(id, { $set: input }, { new: true, runValidators: true, context: "query" });
}

export async function moderatePlatformTemplate(id: string, status: "draft" | "published" | "archived") {
  const publishedAt = status === "published" ? new Date() : null;
  return TemplateModel.findByIdAndUpdate(id, { $set: { status, publishedAt } }, { new: true, runValidators: true });
}

export async function listPlatformInvitations(query: AdminUserQuery) {
  const filter = query.q ? {
    $or: [
      { publicSlug: { $regex: escapeRegex(query.q), $options: "i" } },
      { ownerId: { $regex: escapeRegex(query.q), $options: "i" } },
      { "data.bride.firstName": { $regex: escapeRegex(query.q), $options: "i" } },
      { "data.groom.firstName": { $regex: escapeRegex(query.q), $options: "i" } },
      { "templateSnapshot.templateName": { $regex: escapeRegex(query.q), $options: "i" } },
    ],
  } : {};
  const [records, total] = await Promise.all([
    InvitationDraftModel.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit)
      .select("ownerId data.bride.firstName data.bride.preferredName data.groom.firstName data.groom.preferredName templateSnapshot.templateName status publicSlug moderationStatus moderationReason updatedAt").lean(),
    InvitationDraftModel.countDocuments(filter),
  ]);
  return {
    invitations: records.map((record) => ({
      id: record._id.toString(), ownerId: record.ownerId,
      names: [record.data.bride.preferredName || record.data.bride.firstName, record.data.groom.preferredName || record.data.groom.firstName].filter(Boolean).join(" & ") || "Untitled invitation",
      templateName: record.templateSnapshot?.templateName ?? "Template unavailable",
      status: record.status, ...(record.publicSlug ? { publicSlug: record.publicSlug } : {}),
      moderationStatus: record.moderationStatus ?? "active", moderationReason: record.moderationReason ?? null,
      updatedAt: record.updatedAt?.toISOString() ?? "",
    })),
    pagination: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
  };
}

export async function moderatePlatformInvitation(id: string, status: "active" | "restricted", reason?: string) {
  return InvitationDraftModel.findByIdAndUpdate(
    new Types.ObjectId(id),
    { $set: { moderationStatus: status, moderationReason: status === "restricted" ? reason : null } },
    { new: true, runValidators: true },
  ).select("_id moderationStatus moderationReason").lean();
}

function escapeRegex(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
