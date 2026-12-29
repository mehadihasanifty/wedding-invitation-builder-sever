
export type EmailStatus = "disabled";

export interface EmailService {
  enabled: boolean;

  sendVerification(to: string, url: string): Promise<EmailStatus>;

  sendPasswordReset(to: string, url: string): Promise<EmailStatus>;

  sendWelcome(to: string, name: string): Promise<EmailStatus>;

  sendPasswordChanged(to: string): Promise<EmailStatus>;

  sendInvitationPublished(
    to: string,
    couple: string,
    url: string,
    id: string,
    publishedAt: string | null | undefined,
  ): Promise<EmailStatus>;

  sendInvitationUpdated(
    to: string,
    couple: string,
    url: string,
    id: string,
  ): Promise<EmailStatus>;

  sendInvitationUnpublished(
    to: string,
    couple: string,
    id: string,
  ): Promise<EmailStatus>;

  sendRsvp(
    to: string,
    couple: string,
    name: string,
    response: string,
    count: number,
    url: string,
    responseId: string,
  ): Promise<EmailStatus>;

  sendSupportResponse(
    to: string,
    name: string,
    subject: string,
    response: string,
    ticketId: string,
    respondedAt: string,
  ): Promise<EmailStatus>;
}

export function createEmailService(): EmailService {
  const disabled = async (): Promise<EmailStatus> => "disabled";

  return {
    enabled: false,

    sendVerification: disabled,

    sendPasswordReset: disabled,

    sendWelcome: disabled,

    sendPasswordChanged: disabled,

    sendInvitationPublished: disabled,

    sendInvitationUpdated: disabled,

    sendInvitationUnpublished: disabled,

    sendRsvp: disabled,

    sendSupportResponse: disabled,
  };
}

export const emailService = createEmailService();

export const emailConfigured = false;
