import { betterAuth } from "better-auth";
import type { BetterAuthOptions } from "better-auth";
import { admin } from "better-auth/plugins";
import { Resend } from "resend";
import { env, passwordRecoveryEnabled } from "../../config/env.js";

type AuthDatabaseAdapter = NonNullable<BetterAuthOptions["database"]>;

export function createAuth(database: AuthDatabaseAdapter, adminUserIds: string[] = env.ADMIN_USER_IDS) {
 const resend = passwordRecoveryEnabled && env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : undefined;
 return betterAuth({
  appName: "Everafter",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database,
  plugins: [admin({ adminUserIds, defaultRole: "user" })],
  trustedOrigins: [env.CLIENT_ORIGIN],
  emailAndPassword: {
   enabled: true,
   requireEmailVerification: env.NODE_ENV === "production",
   ...(resend && env.EMAIL_FROM ? {
    sendResetPassword: async ({ user, url }) => {
     const result = await resend.emails.send({
      from: env.EMAIL_FROM!,
      to: user.email,
      subject: "Reset your Everafter password",
      text: `Use this secure link to reset your password: ${url}\n\nIf you did not request this, you can ignore this email.`,
      html: `<p>Use this secure link to reset your password:</p><p><a href="${escapeHtml(url)}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
     });
     if (result.error) throw new Error("Password reset email could not be sent.");
    },
   } : {}),
  },
  emailVerification: resend && env.EMAIL_FROM ? {
   sendOnSignUp: true,
   autoSignInAfterVerification: true,
   sendVerificationEmail: async ({ user, url }) => {
    const result = await resend.emails.send({
     from: env.EMAIL_FROM!,
     to: user.email,
     subject: "Verify your Everafter account",
     text: `Verify your email address to finish creating your Everafter account: ${url}\n\nIf you did not create this account, you can ignore this email.`,
     html: `<p>Verify your email address to finish creating your Everafter account:</p><p><a href="${escapeHtml(url)}">Verify email</a></p><p>If you did not create this account, you can ignore this email.</p>`,
    });
    if (result.error) throw new Error("Verification email could not be sent.");
   },
  } : undefined,
  user: { changeEmail: { enabled: false } },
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

function escapeHtml(value: string) {
 return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

export type AuthInstance = ReturnType<typeof createAuth>;
export type AuthSession = NonNullable<Awaited<ReturnType<AuthInstance["api"]["getSession"]>>>;
