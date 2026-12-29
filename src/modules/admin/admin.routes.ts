
import { Router } from "express";
import type { AuthInstance } from "../auth/auth.js";
import { createRequireAuth } from "../../middlewares/require-auth.js";
import { sendError } from "../../shared/api-response.js";
import { createAdminController } from "./admin.controller.js";
import {
  listAdminTickets,
  updateAdminTicket,
} from "../support/support.controller.js";

export function createAdminRouter(auth: AuthInstance) {
  const router = Router();

  const controller = createAdminController(auth);

  router.use(
    createRequireAuth(auth),
    (req, res, next) => {
      const user = req.authSession?.user;

      if (!user || user.role !== "admin") {
        return sendError(
          res,
          "Administrator access is required.",
          403,
        );
      }

      return next();
    },
  );

  router.get("/overview", controller.overview);

  router.get("/users", controller.users);
  router.post("/users/:id/ban", controller.banUser);
  router.post("/users/:id/unban", controller.unbanUser);

  router.get("/templates", controller.templates);
  router.post("/templates", controller.createTemplate);
  router.patch("/templates/:id", controller.updateTemplate);
  router.patch("/templates/:id/status", controller.setTemplateStatus);

  router.get("/invitations", controller.invitations);
  router.patch(
    "/invitations/:id/moderation",
    controller.moderateInvitation,
  );

  router.get("/deletion-requests", controller.deletionRequests);
  router.post(
    "/deletion-requests/:userId/process",
    controller.processDeletionRequest,
  );

  router.get("/support/tickets", listAdminTickets);
  router.patch("/support/tickets/:id", updateAdminTicket);

  return router;
}
