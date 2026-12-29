
import { betterAuth } from "better-auth";
import type { BetterAuthOptions } from "better-auth";
import { admin } from "better-auth/plugins";
import { createAuthMiddleware } from "better-auth/api";

import { env } from "../../config/env.js";
import {
  emailConfigured,
  emailService,
} from "../notifications/email.service.js";

type AuthDatabaseAdapter = NonNullable<BetterAuthOptions["database"]>;

export function createAuth(database: AuthDatabaseAdapter) {
  return betterAuth({
    appName: "Everafter",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database,

    // Database-based role configuration
    plugins: [
      admin({
        defaultRole: "user",
        adminRoles: ["admin"],
      }),
    ],

    trustedOrigins: [env.CLIENT_ORIGIN],

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: env.NODE_ENV === "production",

      ...(emailConfigured
        ? {
            sendResetPassword: async ({ user, url }) => {
              await emailService.sendPasswordReset(user.email, url);
            },

            onPasswordReset: async ({ user }) => {
              await emailService.sendPasswordChanged(user.email);
            },
          }
        : {}),
    },

    emailVerification: emailConfigured
      ? {
          sendOnSignUp: true,
          autoSignInAfterVerification: true,

          sendVerificationEmail: async ({ user, url }) => {
            await emailService.sendVerification(user.email, url);
          },

          afterEmailVerification: async (user) => {
            await emailService.sendWelcome(user.email, user.name);
          },
        }
      : undefined,

    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/change-password" || !ctx.context.session?.user) {
          return;
        }

        await emailService.sendPasswordChanged(
          ctx.context.session.user.email,
        );
      }),
    },

    user: {
      changeEmail: {
        enabled: false,
      },
    },

    advanced: {
      useSecureCookies: env.NODE_ENV === "production",

      defaultCookieAttributes: {
        sameSite: env.COOKIE_SAME_SITE,
        httpOnly: true,
        secure: env.NODE_ENV === "production",
      },
    },
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;

export type AuthSession = NonNullable<
  Awaited<ReturnType<AuthInstance["api"]["getSession"]>>
>;
