
import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { BetterAuthOptions } from "better-auth";
import { toNodeHandler } from "better-auth/node";
import rateLimit from "express-rate-limit";

import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middlewares/error-handler.js";
import { createAuth } from "./modules/auth/auth.js";
import { createRequireAuth } from "./middlewares/require-auth.js";
import { createUsersRouter } from "./modules/users/users.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { passwordRecoveryEnabled } from "./config/env.js";
import { sendSuccess } from "./shared/api-response.js";
import { createTemplateRouter } from "./modules/templates/template.routes.js";
import { createInvitationRouter } from "./modules/invitations/invitation.routes.js";
import { createMediaRouter } from "./modules/media/media.routes.js";
import { createAdminRouter } from "./modules/admin/admin.routes.js";
import { createSupportRouter } from "./modules/support/support.routes.js";
import { requestContext } from "./middlewares/request-context.js";
import { logEvent } from "./shared/logger.js";

export function createApp(
  auth: ReturnType<typeof createAuth>,
  adminUserIds = env.ADMIN_USER_IDS
) {
  const app = express();

  app.disable("x-powered-by");

  app.get("/", (_req, res) =>
    sendSuccess(res, "Wedding Invitation Builder API.", {
      health: "/api/health",
    })
  );
  app.get("/favicon.ico", (_req, res) => res.status(204).end());

  // Security middleware
  app.use(helmet());

  // Request context
  app.use(requestContext);

  // CORS configuration
  app.use(
    cors({
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    })
  );

  app.options(
    "/{*splat}",
    cors({
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    })
  );

  // Trust only the configured number of proxy hops.
  // Configure TRUST_PROXY_HOPS according to the actual Vercel proxy setup.
  if (env.TRUST_PROXY_HOPS > 0) {
    app.set("trust proxy", env.TRUST_PROXY_HOPS);
  }

  // Root API status route
app.get("/", (_req, res) => {
  sendSuccess(
    res,
    "Wedding Invitation API is running.",
    {
      service: "Wedding Invitation Builder API",
      status: "running",
    }
  );
});

  // Avoid unnecessary favicon 404 errors
  app.get("/favicon.ico", (_req, res) => {
    res.status(204).end();
  });

  // Authentication rate limiter
  const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 12,

    standardHeaders: "draft-8",
    legacyHeaders: false,

    message: {
      success: false,
      message:
        "Too many authentication attempts. Please try again later.",
    },

    // Intentionally use Express req.ip / X-Forwarded-For
    // rather than the RFC Forwarded header.
    validate: {
      forwardedHeader: false,
    },
  });

  app.use("/api/auth/sign-in/email", authRateLimit);
  app.use("/api/auth/sign-up/email", authRateLimit);
  app.use("/api/auth/forget-password", authRateLimit);
  app.use("/api/auth/reset-password", authRateLimit);

  // Authentication error logging
  app.use("/api/auth", (req, res, next) => {
    res.once("finish", () => {
      if (res.statusCode >= 400) {
        logEvent("warn", "auth.request_failed", {
          requestId: req.requestId,
          method: req.method,
          route: req.path,
          status: res.statusCode,
        });
      }
    });

    next();
  });

  // Authentication configuration
  app.get("/api/auth/config", (_req, res) =>
    sendSuccess(
      res,
      "Authentication configuration retrieved.",
      {
        passwordRecoveryEnabled,
      }
    )
  );

  // Better Auth needs the raw request body,
  // so mount this before express.json().
  app.all("/api/auth/*splat", toNodeHandler(auth));

  // Parse JSON request bodies
  app.use(express.json({ limit: "1mb" }));

  // Application routes
  app.use(
    "/api/users",
    createUsersRouter(auth, createRequireAuth(auth))
  );

  app.use(
    "/api/support",
    createSupportRouter(auth, createRequireAuth(auth))
  );

  app.use("/api/templates", createTemplateRouter(auth));
  app.use("/api/invitations", createInvitationRouter(auth));
  app.use("/api/media", createMediaRouter(auth));
  app.use("/api/admin", createAdminRouter(auth, adminUserIds));

  // Health check
  app.use("/api/health", healthRouter);

  // 404 and error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

// Vercel imports the default export as a request handler.
// Initialize once per instance and leave local HTTP listening to server.ts.
const deploymentApp = express();

let initializedApp:
  | Promise<ReturnType<typeof createApp>>
  | undefined;

deploymentApp.use(async (req, res, next) => {
  try {
    initializedApp ??= import("./bootstrap.js")
      .then(({ initializeApplication }) => initializeApplication())
      .catch((error: unknown) => {
        initializedApp = undefined;
        throw error;
      });

    const app = await initializedApp;

    app(req, res, next);
  } catch (error) {
    logEvent("error", "deployment.initialization_failed", {
      errorType:
        error instanceof Error ? error.name : "UnknownError",
    });

    res.status(503).json({
      success: false,
      message: "Service temporarily unavailable.",
    });
  }
});

export default deploymentApp;
