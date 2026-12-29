import type { RequestHandler } from "express";

import { sendError, sendSuccess } from "../../shared/api-response.js";

import {
  createInvitationDraftSchema,
  guestListQuerySchema,
  invitationDraftIdSchema,
  publicSlugParamSchema,
  publishInvitationSchema,
  rsvpSettingsSchema,
  rsvpSubmissionSchema,
  updateInvitationSlugSchema,
  updateInvitationDraftSchema,
  visitorIdSchema,
  invitationListQuerySchema,
} from "./invitation.validation.js";

import {
  createInvitationDraft,
  deleteOwnedInvitation,
  duplicateOwnedInvitation,
  findOwnedInvitationDraft,
  findPublicInvitation,
  listOwnedInvitations,
  listPublishedInvitationSitemapEntries,
  publishOwnedInvitation,
  setOwnedRsvpEnabled,
  unpublishOwnedInvitation,
  updateOwnedInvitationDraft,
  updateOwnedInvitationSlug,
} from "./invitation.service.js";

import {
  exportOwnedGuestResponses,
  getOwnedInvitationAnalytics,
  listOwnedGuestResponses,
  recordPublicInvitationView,
  submitPublicRsvp,
} from "./rsvp.service.js";

import { sitemapPageQuerySchema } from "../../shared/sitemap.validation.js";

// List invitation drafts
export const listDrafts: RequestHandler = async (req, res, next) => {
  try {
    const parsed = invitationListQuerySchema.safeParse(req.query);

    if (!parsed.success) {
      return sendError(
        res,
        "Invitation list filters are invalid.",
        400,
        parsed.error.flatten(),
      );
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const invitations = await listOwnedInvitations(ownerId, parsed.data);

    return sendSuccess(
      res,
      "Invitations retrieved.",
      invitations,
    );
  } catch (error) {
    return next(error);
  }
};

// Get public invitation
export const getPublicInvitation: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsed = publicSlugParamSchema.safeParse(req.params.slug);

    if (!parsed.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    const invitation = await findPublicInvitation(parsed.data);

    if (!invitation) {
      return sendError(res, "Invitation was not found.", 404);
    }

    return sendSuccess(
      res,
      "Published invitation retrieved.",
      invitation,
    );
  } catch (error) {
    return next(error);
  }
};

// Public invitation sitemap
export const getPublicInvitationSitemap: RequestHandler = async (
  _req,
  res,
  next,
) => {
  try {
    const parsed = sitemapPageQuerySchema.safeParse(_req.query);

    if (!parsed.success) {
      return sendError(
        res,
        "Sitemap page is invalid.",
        400,
        parsed.error.flatten(),
      );
    }

    res.set(
      "Cache-Control",
      "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    );

    const entries = await listPublishedInvitationSitemapEntries(
      parsed.data.page,
    );

    return sendSuccess(
      res,
      "Published invitation sitemap entries retrieved.",
      entries,
    );
  } catch (error) {
    return next(error);
  }
};

// Submit public RSVP
export const submitRsvp: RequestHandler = async (req, res, next) => {
  try {
    const slug = publicSlugParamSchema.safeParse(req.params.slug);

    const submission = rsvpSubmissionSchema.safeParse(req.body);

    if (!slug.success) {
      return sendError(
        res,
        "This invitation is not accepting responses.",
        404,
      );
    }

    if (!submission.success) {
      return sendError(
        res,
        "Please check the RSVP details and try again.",
        400,
        submission.error.flatten(),
      );
    }

    const result = await submitPublicRsvp(
      slug.data,
      submission.data,
    );

    if (!result) {
      return sendError(
        res,
        "This invitation is not accepting responses.",
        404,
      );
    }

    return sendSuccess(
      res,
      "Your response has been received. Thank you.",
      { submitted: true },
      201,
    );
  } catch (error) {
    return next(error);
  }
};

// Track public invitation views
export const trackPublicView: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const slug = publicSlugParamSchema.safeParse(req.params.slug);

    const visitorId = visitorIdSchema.safeParse(
      req.body?.visitorId,
    );

    if (!slug.success || !visitorId.success) {
      return sendError(
        res,
        "The view event is invalid.",
        400,
      );
    }

    const recorded = await recordPublicInvitationView(
      slug.data,
      visitorId.data,
    );

    if (!recorded) {
      return sendError(
        res,
        "Invitation was not found.",
        404,
      );
    }

    return sendSuccess(
      res,
      "Invitation view recorded.",
      { recorded: true },
      202,
    );
  } catch (error) {
    return next(error);
  }
};

// Update RSVP settings
export const setRsvpSettings: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const id = invitationDraftIdSchema.safeParse(req.params.id);

    const settings = rsvpSettingsSchema.safeParse(req.body);

    if (!id.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    if (!settings.success) {
      return sendError(
        res,
        "RSVP settings are invalid.",
        400,
        settings.error.flatten(),
      );
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const result = await setOwnedRsvpEnabled(
      ownerId,
      id.data,
      settings.data.enabled,
    );

    if (!result) {
      return sendError(res, "Invitation was not found.", 404);
    }

    return sendSuccess(
      res,
      settings.data.enabled
        ? "RSVP is enabled."
        : "RSVP is disabled.",
      result,
    );
  } catch (error) {
    return next(error);
  }
};

// List guest responses
export const listGuestResponses: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const id = invitationDraftIdSchema.safeParse(req.params.id);

    const query = guestListQuerySchema.safeParse(req.query);

    if (!id.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    if (!query.success) {
      return sendError(
        res,
        "Guest list filters are invalid.",
        400,
        query.error.flatten(),
      );
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const responses = await listOwnedGuestResponses(
      ownerId,
      id.data,
      query.data,
    );

    return sendSuccess(
      res,
      "Guest responses retrieved.",
      responses,
    );
  } catch (error) {
    return next(error);
  }
};

// CSV cell protection against spreadsheet formula injection
function csvCell(value: string | number) {
  const safe = String(value).replace(/^[=+@\-]/, "'$&");

  return `"${safe.replace(/"/g, '""')}"`;
}

// Export guest responses
export const exportGuestResponses: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const id = invitationDraftIdSchema.safeParse(req.params.id);

    if (!id.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const { responses, truncated } =
      await exportOwnedGuestResponses(ownerId, id.data);

    const rows = [
      [
        "Guest name",
        "RSVP",
        "Attendees",
        "Message",
        "Submitted at",
      ],
      ...responses.map((guest) => [
        guest.guestName,
        guest.response,
        guest.attendeeCount,
        guest.message,
        guest.createdAt?.toISOString() ?? "",
      ]),
    ];

    if (truncated) {
      rows.push([
        "Export note",
        "First 10,000 responses shown",
        "",
        "Narrow the guest list or contact support for a larger export.",
        "",
      ]);
    }

    const csv = `\uFEFF${rows
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n")}`;

    res
      .type("text/csv; charset=utf-8")
      .set(
        "Content-Disposition",
        `attachment; filename="invitation-${id.data}-guests.csv"`,
      );

    return res.status(200).send(csv);
  } catch (error) {
    return next(error);
  }
};

// Invitation analytics
export const invitationAnalytics: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const id = invitationDraftIdSchema.safeParse(req.params.id);

    if (!id.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const analytics = await getOwnedInvitationAnalytics(
      ownerId,
      id.data,
    );

    return sendSuccess(
      res,
      "Invitation analytics retrieved.",
      analytics,
    );
  } catch (error) {
    return next(error);
  }
};

// Publish invitation
export const publishDraft: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsedId = invitationDraftIdSchema.safeParse(
      req.params.id,
    );

    const parsedBody = publishInvitationSchema.safeParse(
      req.body ?? {},
    );

    if (!parsedId.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    if (!parsedBody.success) {
      return sendError(
        res,
        "Public URL details are invalid.",
        400,
        parsedBody.error.flatten(),
      );
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const invitation = await publishOwnedInvitation(
      ownerId,
      parsedId.data,
      parsedBody.data.slug,
    );

    if (!invitation) {
      return sendError(res, "Invitation was not found.", 404);
    }

    return sendSuccess(
      res,
      "Invitation published.",
      invitation,
    );
  } catch (error) {
    return next(error);
  }
};

// Unpublish invitation
export const unpublishDraft: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsedId = invitationDraftIdSchema.safeParse(
      req.params.id,
    );

    if (!parsedId.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const invitation = await unpublishOwnedInvitation(
      ownerId,
      parsedId.data,
    );

    if (!invitation) {
      return sendError(
        res,
        "Published invitation was not found.",
        404,
      );
    }

    return sendSuccess(
      res,
      "Invitation unpublished. Its public URL is reserved for you.",
      invitation,
    );
  } catch (error) {
    return next(error);
  }
};

// Change invitation slug
export const changeInvitationSlug: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsedId = invitationDraftIdSchema.safeParse(
      req.params.id,
    );

    const parsedBody = updateInvitationSlugSchema.safeParse(
      req.body,
    );

    if (!parsedId.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    if (!parsedBody.success) {
      return sendError(
        res,
        "Public URL details are invalid.",
        400,
        parsedBody.error.flatten(),
      );
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const invitation = await updateOwnedInvitationSlug(
      ownerId,
      parsedId.data,
      parsedBody.data.slug,
    );

    if (!invitation) {
      return sendError(
        res,
        "Published invitation was not found.",
        404,
      );
    }

    return sendSuccess(
      res,
      "Public URL updated.",
      invitation,
    );
  } catch (error) {
    return next(error);
  }
};

// Create invitation draft
export const createDraft: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsed = createInvitationDraftSchema.safeParse(
      req.body,
    );

    if (!parsed.success) {
      return sendError(
        res,
        "Draft details are invalid.",
        400,
        parsed.error.flatten(),
      );
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const draft = await createInvitationDraft(
      ownerId,
      parsed.data,
    );

    if (!draft) {
      return sendError(
        res,
        "The selected template is not available.",
        404,
      );
    }

    return sendSuccess(
      res,
      "Invitation draft saved.",
      draft,
      201,
    );
  } catch (error) {
    return next(error);
  }
};

// Get invitation draft
export const getDraft: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsedId = invitationDraftIdSchema.safeParse(
      req.params.id,
    );

    if (!parsedId.success) {
      return sendError(res, "Draft was not found.", 404);
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const draft = await findOwnedInvitationDraft(
      ownerId,
      parsedId.data,
    );

    if (!draft) {
      return sendError(res, "Draft was not found.", 404);
    }

    return sendSuccess(
      res,
      "Invitation draft retrieved.",
      draft,
    );
  } catch (error) {
    return next(error);
  }
};

// Update invitation draft
export const updateDraft: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsedId = invitationDraftIdSchema.safeParse(
      req.params.id,
    );

    if (!parsedId.success) {
      return sendError(res, "Draft was not found.", 404);
    }

    const parsedBody = updateInvitationDraftSchema.safeParse(
      req.body,
    );

    if (!parsedBody.success) {
      return sendError(
        res,
        "Draft details are invalid.",
        400,
        parsedBody.error.flatten(),
      );
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const draft = await updateOwnedInvitationDraft(
      ownerId,
      parsedId.data,
      parsedBody.data,
    );

    if (!draft) {
      return sendError(res, "Draft was not found.", 404);
    }

    return sendSuccess(
      res,
      "Invitation draft updated.",
      draft,
    );
  } catch (error) {
    return next(error);
  }
};

// Duplicate invitation draft
export const duplicateDraft: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsedId = invitationDraftIdSchema.safeParse(
      req.params.id,
    );

    if (!parsedId.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const draft = await duplicateOwnedInvitation(
      ownerId,
      parsedId.data,
    );

    if (!draft) {
      return sendError(res, "Invitation was not found.", 404);
    }

    return sendSuccess(
      res,
      "Invitation duplicated as a draft.",
      draft,
      201,
    );
  } catch (error) {
    return next(error);
  }
};

// Delete invitation draft
export const deleteDraft: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const parsedId = invitationDraftIdSchema.safeParse(
      req.params.id,
    );

    if (!parsedId.success) {
      return sendError(res, "Invitation was not found.", 404);
    }

    const ownerId = req.authSession?.user.id;

    if (!ownerId) {
      return sendError(res, "Authentication is required.", 401);
    }

    const deleted = await deleteOwnedInvitation(
      ownerId,
      parsedId.data,
    );

    if (!deleted) {
      return sendError(res, "Invitation was not found.", 404);
    }

    return sendSuccess(
      res,
      "Invitation deleted.",
      { id: parsedId.data },
    );
  } catch (error) {
    return next(error);
  }
};