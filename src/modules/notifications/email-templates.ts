export interface EmailMessage { subject: string; text: string; html: string }

function escapeHtml(value: string): string {
	return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

export function brandedEmail(input: { title: string; greeting: string; body: string; actionLabel?: string; actionUrl?: string; note?: string }): EmailMessage {
	const title = escapeHtml(input.title);
	const greeting = escapeHtml(input.greeting);
	const body = escapeHtml(input.body);
	const note = input.note ? escapeHtml(input.note) : "";
	const action = input.actionLabel && input.actionUrl
		? `<p style="margin:28px 0"><a href="${escapeHtml(input.actionUrl)}" style="display:inline-block;background:#775044;color:#fff;padding:13px 22px;border-radius:999px;text-decoration:none">${escapeHtml(input.actionLabel)}</a></p>`
		: "";
	return {
		subject: input.title,
		text: `${input.title}\n\n${input.greeting}\n\n${input.body}${input.actionLabel && input.actionUrl ? `\n\n${input.actionLabel}: ${input.actionUrl}` : ""}${input.note ? `\n\n${input.note}` : ""}\n\nEverafter`,
		html: `<!doctype html><html><body style="margin:0;background:#f7f3ed;color:#332c29;font-family:Arial,sans-serif"><main style="max-width:560px;margin:32px auto;padding:38px 30px;background:#fff;border:1px solid #eadfd3;border-radius:20px"><p style="color:#9a715f;letter-spacing:.16em;text-transform:uppercase;font-size:12px">Everafter</p><h1 style="font-family:Georgia,serif;font-weight:400;font-size:30px">${title}</h1><p>${greeting}</p><p style="line-height:1.7">${body}</p>${action}${note ? `<p style="color:#716964;font-size:13px">${note}</p>` : ""}<hr style="border:0;border-top:1px solid #eee6dd;margin:32px 0"><p style="color:#716964;font-size:12px">You are receiving this message about your Everafter account or invitation.</p></main></body></html>`,
	};
}

export const emailTemplates = {
	verify: (url: string) => brandedEmail({ title: "Verify your email", greeting: "Welcome to Everafter.", body: "Confirm your email address to finish setting up your account.", actionLabel: "Verify email", actionUrl: url, note: "If you did not create this account, you can ignore this message." }),
	reset: (url: string) => brandedEmail({ title: "Reset your password", greeting: "A password reset was requested for your account.", body: "Use the secure link below to choose a new password.", actionLabel: "Reset password", actionUrl: url, note: "If you did not request this, ignore this message. The link expires according to your account security settings." }),
	welcome: (name: string) => brandedEmail({ title: "Welcome to Everafter", greeting: `Hello ${name},`, body: "Your email is verified and your account is ready. You can now choose a template and create your invitation." }),
	passwordChanged: () => brandedEmail({ title: "Your password was changed", greeting: "This is a security notice.", body: "The password for your Everafter account was successfully changed.", note: "If you did not make this change, reset your password and contact support." }),
	invitationPublished: (couple: string, url: string) => brandedEmail({ title: "Your invitation is published", greeting: `Hello ${couple},`, body: "Your wedding invitation is now available at its public link.", actionLabel: "View invitation", actionUrl: url }),
	invitationUpdated: (couple: string, url: string) => brandedEmail({ title: "Your invitation was updated", greeting: `Hello ${couple},`, body: "Your published wedding invitation has been updated.", actionLabel: "View invitation", actionUrl: url }),
	invitationUnpublished: (couple: string) => brandedEmail({ title: "Your invitation is unpublished", greeting: `Hello ${couple},`, body: "Your invitation is no longer publicly available. You can publish it again from your dashboard." }),
	rsvpReceived: (couple: string, name: string, response: string, count: number, url: string) => brandedEmail({ title: "A guest responded", greeting: `Hello ${couple},`, body: `${name} ${response === "attending" ? "will attend" : "cannot attend"}${response === "attending" ? ` with ${count} attendee${count === 1 ? "" : "s"}` : ""}.`, actionLabel: "Manage responses", actionUrl: url, note: "Guest message details are kept in your private dashboard." }),
	supportResponse: (name: string, subject: string, response: string, ticketId: string) => brandedEmail({ title: "A reply from Everafter support", greeting: `Hello ${name},`, body: `We replied to your support request “${subject}”.\n\n${response}`, note: `Support request reference: ${ticketId}` }),
};
