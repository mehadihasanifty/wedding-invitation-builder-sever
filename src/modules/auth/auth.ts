
import { betterAuth } from "better-auth";
import type { BetterAuthOptions } from "better-auth";
import { admin } from "better-auth/plugins";

import { env } from "../../config/env.js";

type AuthDatabaseAdapter = NonNullable<
  BetterAuthOptions["database"]
>;

export function createAuth(database: AuthDatabaseAdapter) {
  return betterAuth({
    appName: "Everafter",

    baseURL: env.BETTER_AUTH_URL,

    secret: env.BETTER_AUTH_SECRET,

    database,

    // Database-based role configuration.
    plugins: [
      admin({
        defaultRole: "user",
        adminRoles: ["admin"],
      }),
    ],

    trustedOrigins: [env.CLIENT_ORIGIN],

    // Email verification is disabled because no email provider is configured.
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },

    // Email verification and password reset email are disabled.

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
