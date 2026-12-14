import { describe, expect, it, vi } from "vitest";
import { createEmailService, type EmailLogger, type EmailTransport } from "../src/modules/notifications/email.service.js";
import { emailTemplates } from "../src/modules/notifications/email-templates.js";
import { NotificationPreferenceModel } from "../src/modules/notifications/notification-preference.model.js";
import { defaultNotificationPreferences } from "../src/modules/notifications/notification-preference.service.js";

describe("notification email service", () => {
	it("sends centrally rendered emails with stable idempotency keys", async () => {
		const send = vi.fn().mockResolvedValue({ id: "provider-id" });
		const logger: EmailLogger = { info: vi.fn(), warn: vi.fn() };
		const service = createEmailService({ send } as EmailTransport, "Everafter <mail@example.test>", logger);
		await expect(service.sendInvitationPublished("owner@example.test", "Avery & Jordan", "https://example.test/invite/avery-jordan", "invitation-id")).resolves.toBe("sent");
		expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "owner@example.test", from: "Everafter <mail@example.test>", subject: "Your invitation is published" }), expect.stringMatching(/^invitation:invitation-id:published:/));
	});

	it("retries temporary provider failures once but absorbs final delivery failure", async () => {
		const send = vi.fn().mockResolvedValueOnce({ error: { statusCode: 503, name: "application_error" } }).mockResolvedValueOnce({ id: "ok" });
		const service = createEmailService({ send } as EmailTransport, "mail@example.test", { info: vi.fn(), warn: vi.fn() });
		await expect(service.sendWelcome("owner@example.test", "Avery")).resolves.toBe("sent");
		expect(send).toHaveBeenCalledTimes(2);
	});

	it("does not contact a provider when it is unconfigured", async () => {
		const send = vi.fn();
		const service = createEmailService(undefined, undefined, { info: vi.fn(), warn: vi.fn() });
		await expect(service.sendVerification("owner@example.test", "https://example.test/token")).resolves.toBe("disabled");
		expect(send).not.toHaveBeenCalled();
	});

	it("escapes dynamic values in HTML email templates", () => {
		const email = emailTemplates.welcome("<img src=x onerror=alert(1)>");
		expect(email.html).not.toContain("<img src=x");
		expect(email.html).toContain("&lt;img src=x");
	});

	it("renders support replies as escaped text with a stable private reference", () => {
		const email = emailTemplates.supportResponse("Avery", "<script>title</script>", "<img src=x onerror=alert(1)>", "ticket-123");
		expect(email.html).not.toContain("<script>");
		expect(email.html).not.toContain("<img src=x");
		expect(email.html).toContain("&lt;img src=x");
		expect(email.text).toContain("ticket-123");
	});

	it("stores only the supported owner notification preferences", async () => {
		const preference = new NotificationPreferenceModel({ userId: "user-1", invitationEmailsEnabled: false, rsvpEmailsEnabled: true });
		await expect(preference.validate()).resolves.toBeUndefined();
		expect(defaultNotificationPreferences).toEqual({ invitationEmailsEnabled: true, rsvpEmailsEnabled: true });
		const index = NotificationPreferenceModel.schema.indexes().find(([fields]) => "userId" in fields);
		expect(index?.[1]).toMatchObject({ unique: true });
	});
});
