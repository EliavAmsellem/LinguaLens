import { Resend } from 'resend';

export interface EmailRecipient {
  email: string;
  name?: string;
}

export interface EmailContent {
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailParams {
  to: EmailRecipient[];
  from: EmailRecipient;
  subject: string;
  html: string;
  text?: string;
}

class EmailService {
  private resend: Resend | null = null;

  constructor() {
    const apiKey = process.env.RESEND_API_KEY;
    if (apiKey) {
      this.resend = new Resend(apiKey);
    } else {
      console.warn('RESEND_API_KEY not found. Email functionality will be disabled.');
    }
  }

  async sendEmail(params: SendEmailParams): Promise<{ success: boolean; messageId?: string; error?: string }> {
    if (!this.resend) {
      return {
        success: false,
        error: 'Email service not configured. RESEND_API_KEY missing.'
      };
    }

    try {
      const { data, error } = await this.resend.emails.send({
        from: `${params.from.name || 'ChangeWatch'} <${params.from.email}>`,
        to: params.to.map(recipient => recipient.email),
        subject: params.subject,
        html: params.html,
        text: params.text
      });

      if (error) {
        console.error('Resend API error:', error);
        return {
          success: false,
          error: error.message || 'Failed to send email'
        };
      }

      return {
        success: true,
        messageId: data?.id
      };
    } catch (error) {
      console.error('Email service error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  async sendBulkEmails(emails: SendEmailParams[]): Promise<{ success: boolean; sent: number; failed: number; errors: string[] }> {
    const results = await Promise.allSettled(
      emails.map(email => this.sendEmail(email))
    );

    let sent = 0;
    let failed = 0;
    const errors: string[] = [];

    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value.success) {
        sent++;
      } else {
        failed++;
        const errorMsg = result.status === 'fulfilled' 
          ? result.value.error 
          : result.reason?.message || 'Unknown error';
        errors.push(`Email ${index + 1}: ${errorMsg}`);
      }
    });

    return {
      success: sent > 0,
      sent,
      failed,
      errors
    };
  }

  isConfigured(): boolean {
    return this.resend !== null;
  }
}

export const emailService = new EmailService();
