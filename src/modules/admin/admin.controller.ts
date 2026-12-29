
import type { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";

import { sendError, sendSuccess } from "../../shared/api-response.js";

import {
  adminObjectIdSchema,
  adminTemplateCreateSchema,
  adminTemplateUpdateSchema,
  adminUserIdSchema,
  adminUserQuerySchema,
  invitationModerationSchema,
  moderationReasonSchema,
  templateStatusSchema,
} from "./admin.validation.js";

import {
  createPlatformTemplate,
  getPlatformOverview,
  listPlatformInvitations,
  listPlatformTemplates,
  listPlatformUsers,
  moderatePlatformInvitation,
  moderatePlatformTemplate,
  updatePlatformTemplate,
} from "./admin.service.js";

import type { AuthInstance } from "../auth/auth.js";

import {
  listAccountDeletionRequests,
  processAccountDeletionRequest,
} from "../users/account-deletion.service.js";

export function createAdminController(auth: AuthInstance): {
  overview: RequestHandler;
  users: RequestHandler;
  banUser: RequestHandler;
  unbanUser: RequestHandler;
  templates: RequestHandler;
  createTemplate: RequestHandler;
  updateTemplate: RequestHandler;
  setTemplateStatus: RequestHandler;
  invitations: RequestHandler;
  moderateInvitation: RequestHandler;
  deletionRequests: RequestHandler;
  processDeletionRequest: RequestHandler;
} {
  const isAdminUser = async (
    userId: string,
    headers: ReturnType<typeof fromNodeHeaders>,
  ): Promise<boolean> => {
    const result = await auth.api.listUsers({
      headers,
      query: {
        filterField: "id",
        filterValue: userId,
        limit: 1,
      },
    });

    return result.users.some(
      (user) => user.id === userId && user.role === "admin",
    );
  };

  const overview: RequestHandler = async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Platform overview retrieved.",
        await getPlatformOverview(auth, fromNodeHeaders(req.headers)),
      );
    } catch (error) {
      return next(error);
    }
  };

  const users: RequestHandler = async (req, res, next) => {
    try {
      const parsed = adminUserQuerySchema.safeParse(req.query);

      if (!parsed.success) {
        return sendError(
          res,
          "User filters are invalid.",
          400,
          parsed.error.flatten(),
        );
      }

      return sendSuccess(
        res,
        "Users retrieved.",
        await listPlatformUsers(
          auth,
          fromNodeHeaders(req.headers),
          parsed.data,
        ),
      );
    } catch (error) {
      return next(error);
    }
  };

  const banUser: RequestHandler = async (req, res, next) => {
    try {
      const id = adminUserIdSchema.safeParse(req.params.id);
      const body = moderationReasonSchema.safeParse(req.body);

      if (!id.success) {
        return sendError(res, "User was not found.", 404);
      }

      if (!body.success) {
        return sendError(
          res,
          "A moderation reason is required.",
          400,
          body.error.flatten(),
        );
      }

      const headers = fromNodeHeaders(req.headers);

      if (await isAdminUser(id.data, headers)) {
        return sendError(
          res,
          "Admin accounts cannot be suspended through this control.",
          409,
        );
      }

      const result = await auth.api.banUser({
        headers,
        body: {
          userId: id.data,
          banReason: body.data.reason,
        },
      });

      return sendSuccess(res, "User suspended.", {
        id: result.user.id,
        banned: result.user.banned ?? false,
      });
    } catch (error) {
      return next(error);
    }
  };

  const unbanUser: RequestHandler = async (req, res, next) => {
    try {
      const id = adminUserIdSchema.safeParse(req.params.id);

      if (!id.success) {
        return sendError(res, "User was not found.", 404);
      }

      const result = await auth.api.unbanUser({
        headers: fromNodeHeaders(req.headers),
        body: {
          userId: id.data,
        },
      });

      return sendSuccess(res, "User restored.", {
        id: result.user.id,
        banned: result.user.banned ?? false,
      });
    } catch (error) {
      return next(error);
    }
  };

  const templates: RequestHandler = async (req, res, next) => {
    try {
      const parsed = adminUserQuerySchema.safeParse(req.query);

      if (!parsed.success) {
        return sendError(
          res,
          "Template filters are invalid.",
          400,
          parsed.error.flatten(),
        );
      }

      return sendSuccess(
        res,
        "Templates retrieved.",
        await listPlatformTemplates(parsed.data),
      );
    } catch (error) {
      return next(error);
    }
  };

  const createTemplate: RequestHandler = async (req, res, next) => {
    try {
      const parsed = adminTemplateCreateSchema.safeParse(req.body);

      if (!parsed.success) {
        return sendError(
          res,
          "Template details are invalid.",
          400,
          parsed.error.flatten(),
        );
      }

      const template = await createPlatformTemplate(parsed.data);

      return sendSuccess(
        res,
        "Template created as a draft.",
        {
          id: template._id.toString(),
          slug: template.slug,
          status: template.status,
        },
        201,
      );
    } catch (error) {
      return next(error);
    }
  };

  const updateTemplate: RequestHandler = async (req, res, next) => {
    try {
      const id = adminObjectIdSchema.safeParse(req.params.id);
      const parsed = adminTemplateUpdateSchema.safeParse(req.body);

      if (!id.success) {
        return sendError(res, "Template was not found.", 404);
      }

      if (!parsed.success) {
        return sendError(
          res,
          "Template changes are invalid.",
          400,
          parsed.error.flatten(),
        );
      }

      const template = await updatePlatformTemplate(id.data, parsed.data);

      if (!template) {
        return sendError(res, "Template was not found.", 404);
      }

      return sendSuccess(res, "Template updated.", {
        id: template._id.toString(),
        slug: template.slug,
        status: template.status,
      });
    } catch (error) {
      return next(error);
    }
  };

  const setTemplateStatus: RequestHandler = async (req, res, next) => {
    try {
      const id = adminObjectIdSchema.safeParse(req.params.id);
      const body = templateStatusSchema.safeParse(req.body);

      if (!id.success) {
        return sendError(res, "Template was not found.", 404);
      }

      if (!body.success) {
        return sendError(
          res,
          "Template status is invalid.",
          400,
          body.error.flatten(),
        );
      }

      const template = await moderatePlatformTemplate(
        id.data,
        body.data.status,
      );

      if (!template) {
        return sendError(res, "Template was not found.", 404);
      }

      return sendSuccess(res, "Template moderation status updated.", {
        id: template._id.toString(),
        status: template.status,
      });
    } catch (error) {
      return next(error);
    }
  };

  const invitations: RequestHandler = async (req, res, next) => {
    try {
      const parsed = adminUserQuerySchema.safeParse(req.query);

      if (!parsed.success) {
        return sendError(
          res,
          "Invitation filters are invalid.",
          400,
          parsed.error.flatten(),
        );
      }

      return sendSuccess(
        res,
        "Invitations retrieved for moderation.",
        await listPlatformInvitations(parsed.data),
      );
    } catch (error) {
      return next(error);
    }
  };

  const moderateInvitation: RequestHandler = async (req, res, next) => {
    try {
      const id = adminObjectIdSchema.safeParse(req.params.id);
      const body = invitationModerationSchema.safeParse(req.body);

      if (!id.success) {
        return sendError(res, "Invitation was not found.", 404);
      }

      if (!body.success) {
        return sendError(
          res,
          "Invitation moderation details are invalid.",
          400,
          body.error.flatten(),
        );
      }

      const result = await moderatePlatformInvitation(
        id.data,
        body.data.status,
        body.data.reason,
      );

      if (!result) {
        return sendError(res, "Invitation was not found.", 404);
      }

      return sendSuccess(
        res,
        body.data.status === "restricted"
          ? "Invitation restricted."
          : "Invitation restored.",
        {
          id: result._id.toString(),
          status: result.moderationStatus,
          reason: result.moderationReason ?? null,
        },
      );
    } catch (error) {
      return next(error);
    }
  };

  const deletionRequests: RequestHandler = async (_req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Pending account deletion requests retrieved.",
        await listAccountDeletionRequests(auth),
      );
    } catch (error) {
      return next(error);
    }
  };

  const processDeletionRequest: RequestHandler = async (
    req,
    res,
    next,
  ) => {
    try {
      const id = adminUserIdSchema.safeParse(req.params.userId);

      if (!id.success) {
        return sendError(
          res,
          "Account deletion request was not found.",
          404,
        );
      }

      const headers = fromNodeHeaders(req.headers);

      if (await isAdminUser(id.data, headers)) {
        return sendError(
          res,
          "Admin accounts cannot be deleted through this workflow.",
          409,
        );
      }

      const deleted = await processAccountDeletionRequest(
        auth,
        headers,
        id.data,
      );

      if (!deleted) {
        return sendError(
          res,
          "Pending account deletion request was not found.",
          404,
        );
      }

      return sendSuccess(
        res,
        "The requested account and its associated data were deleted.",
        {
          deleted: true,
        },
      );
    } catch (error) {
      return next(error);
    }
  };

  return {
    overview,
    users,
    banUser,
    unbanUser,
    templates,
    createTemplate,
    updateTemplate,
    setTemplateStatus,
    invitations,
    moderateInvitation,
    deletionRequests,
    processDeletionRequest,
  };
}
