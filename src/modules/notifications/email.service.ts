import { createHash } from "node:crypto";
import { Resend } from "resend";
import { env, passwordRecoveryEnabled } from "../../config/env.js";
import { emailTemplates, type EmailMessage } from "./email-templates.js";

export interface EmailTransport { send(message: EmailMessage & { from: string; to: string }, idempotencyKey: string): Promise<{ id?: string; error?: { name?: string; statusCode?: number | null } | null }> }
export interface EmailLogger { info(event: string, metadata: Record<string, string | number | undefined>): void; warn(event: string, metadata: Record<string, string | number | undefined>): void }
const logger: EmailLogger = { info: (event, metadata) => console.info(event, metadata), warn: (event, metadata) => console.warn(event, metadata) };
const resend = env.NODE_ENV !== "test" && env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : undefined;
const defaultTransport: EmailTransport | undefined = resend ? {
	async send(message, idempotencyKey) {
		const result = await resend!.emails.send(message, { idempotencyKey });
		return result.error ? { error: { name: result.error.name, statusCode: result.error.statusCode } } : { id: result.data?.id };
	},
} : undefined;

export function createEmailService(transport: EmailTransport | undefined = defaultTransport, from = env.EMAIL_FROM, log = logger) {
	async function send(to: string, message: EmailMessage, key: string) {
		if (!transport || !from) { log.info("email.skipped", { key, reason: "provider_not_configured" }); return "disabled" as const; }
		for (let attempt = 0; attempt < 2; attempt += 1) {
			try {
				const result = await transport.send({ ...message, from, to }, key);
				if (!result.error) { log.info("email.sent", { key, providerId: result.id }); return "sent" as const; }
				const retryable = (result.error.statusCode ?? 0) === 429 || (result.error.statusCode ?? 0) >= 500 || result.error.name === "concurrent_idempotent_requests";
				if (attempt === 0 && retryable) { await retryDelay(); continue; }
				log.warn("email.failed", { key, statusCode: result.error.statusCode ?? undefined, providerError: result.error.name ?? "provider_error" });
				return "failed" as const;
			} catch (error) {
				if (attempt === 0) { await retryDelay(); continue; }
				log.warn("email.failed", { key, errorType: error instanceof Error ? error.name : "unknown" });
				return "failed" as const;
			}
		}
		return "failed" as const;
	}
	return {
		enabled: Boolean(transport && from),
		sendVerification: (to: string, url: string) => send(to, emailTemplates.verify(url), "account:verify:" + safeKey(to, url)),
		sendPasswordReset: (to: string, url: string) => send(to, emailTemplates.reset(url), "account:reset:" + safeKey(to, url)),
		sendWelcome: (to: string, name: string) => send(to, emailTemplates.welcome(name), "account:welcome:" + safeKey(to)),
		sendPasswordChanged: (to: string) => send(to, emailTemplates.passwordChanged(), "account:password-changed:" + safeKey(to, new Date().toISOString().slice(0, 13))),
		sendInvitationPublished: (to: string, couple: string, url: string, id: string, publishedAt: string | null | undefined) => send(to, emailTemplates.invitationPublished(couple, url), `invitation:${id}:published:${publishedAt ?? new Date().toISOString()}`),
		sendInvitationUpdated: (to: string, couple: string, url: string, id: string) => send(to, emailTemplates.invitationUpdated(couple, url), `invitation:${id}:updated:${new Date().toISOString().slice(0, 10)}`),
		sendInvitationUnpublished: (to: string, couple: string, id: string) => send(to, emailTemplates.invitationUnpublished(couple), `invitation:${id}:unpublished:${new Date().toISOString().slice(0, 10)}`),
		sendRsvp: (to: string, couple: string, name: string, response: string, count: number, url: string, responseId: string) => send(to, emailTemplates.rsvpReceived(couple, name, response, count, url), `rsvp:${responseId}`),
		sendSupportResponse: (to: string, name: string, subject: string, response: string, ticketId: string, respondedAt: string) => send(to, emailTemplates.supportResponse(name, subject, response, ticketId), `support:${ticketId}:response:${respondedAt}`),
	};
}

function safeKey(...parts: string[]) { return createHash("sha256").update(parts.join(":" )).digest("hex"); }
function retryDelay() { return new Promise<void>((resolve) => setTimeout(resolve, 250)); }

export const emailService = createEmailService();
export const emailConfigured = passwordRecoveryEnabled && env.NODE_ENV !== "test";
