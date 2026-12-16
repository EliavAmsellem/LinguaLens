import { storage } from './storage';
import { emailService, type EmailRecipient, type SendEmailParams } from './email-service';
import { generateEmailHtml, generateEmailSubject, type DetectedChange } from './email-templates';
import { logError } from './error-logger';
import type { SupportedLanguage } from './translation-service';
import type { MonitoredSite, GlobalRecipient, SiteRecipient } from '@shared/schema';

interface RecipientGroup {
  language: SupportedLanguage;
  recipients: EmailRecipient[];
}

class NotificationService {
  async sendChangeNotifications(site: MonitoredSite, changes: DetectedChange[], filterEmail?: string): Promise<void> {
    if (!emailService.isConfigured()) {
      console.warn('Email service not configured. Skipping notifications.');
      return;
    }

    if (changes.length === 0) {
      console.log('No changes to notify about');
      return;
    }

    let globalRecipients: GlobalRecipient[] = [];
    let siteRecipients: SiteRecipient[] = [];
    try {
      globalRecipients = await storage.getAllGlobalRecipients();
      siteRecipients = await storage.getRecipients(site.id);
    } catch (error) {
      console.error('Error fetching recipients from database:', error);
      return;
    }

    let recipientsToProcess = [...globalRecipients, ...siteRecipients];
    
    if (filterEmail) {
      recipientsToProcess = recipientsToProcess.filter(r => r.email === filterEmail);
    }

    const seen = new Set<string>();
    const allRecipients = recipientsToProcess.flatMap(r =>
      r.languages.map(lang => ({
        email: r.email,
        name: undefined,
        language: lang as SupportedLanguage
      }))
    ).filter(r => {
      // A global and a site recipient with the same address would otherwise get the email twice.
      const key = `${r.email.toLowerCase()}|${r.language}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (allRecipients.length === 0) {
      console.log('No recipients configured for notifications');
      return;
    }

    const recipientsByLanguage = this.groupByLanguage(allRecipients);

    console.log(`Sending notifications to ${allRecipients.length} recipients in ${recipientsByLanguage.length} languages`);

    const results = [];
    for (const group of recipientsByLanguage) {
      const result = await this.sendLanguageSpecificEmail(site, changes, group);
      results.push({ status: 'fulfilled' as const, value: result });
      if (recipientsByLanguage.indexOf(group) < recipientsByLanguage.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    let successCount = 0;
    let failCount = 0;

    results.forEach((result, index) => {
      if (result.value.success) {
        successCount++;
        console.log(`✓ Sent ${recipientsByLanguage[index].language} emails to ${recipientsByLanguage[index].recipients.length} recipients`);
      } else {
        failCount++;
        console.error(`✗ Failed to send ${recipientsByLanguage[index].language} emails:`, result.value.error);
        logError({
          type: 'email_error',
          message: `Failed to send ${recipientsByLanguage[index].language} email notifications`,
          details: result.value.error,
          siteId: site.id,
          siteName: site.name,
        });
      }
    });

    console.log(`Notification summary: ${successCount} successful, ${failCount} failed`);
  }

  private groupByLanguage(recipients: Array<{ email: string; name?: string; language: SupportedLanguage }>): RecipientGroup[] {
    const groups = new Map<SupportedLanguage, EmailRecipient[]>();

    recipients.forEach(recipient => {
      const language = recipient.language;
      if (!groups.has(language)) {
        groups.set(language, []);
      }
      groups.get(language)!.push({
        email: recipient.email,
        name: recipient.name
      });
    });

    return Array.from(groups.entries()).map(([language, recipients]) => ({
      language,
      recipients
    }));
  }

  private async sendLanguageSpecificEmail(
    site: MonitoredSite,
    changes: DetectedChange[],
    group: RecipientGroup
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const subject = await generateEmailSubject(site.name, changes.length, group.language);
      const html = await generateEmailHtml(
        {
          siteName: site.name,
          siteUrl: site.url,
          changes
        },
        group.language
      );

      const user = await storage.getFirstUser();
      const fromEmail = user?.contactEmail || 'noreply@changewatch.app';
      const fromName = user?.organizationName || 'ChangeWatch';

      // One message per recipient so addresses are not disclosed to the other recipients.
      const result = await emailService.sendBulkEmails(
        group.recipients.map(recipient => ({
          to: [recipient],
          from: { email: fromEmail, name: fromName },
          subject,
          html,
        }))
      );

      return result.failed === 0
        ? { success: true }
        : { success: false, error: `${result.failed} of ${group.recipients.length} failed: ${result.errors.join('; ')}` };
    } catch (error) {
      console.error(`Error sending ${group.language} notifications:`, error);
      logError({
        type: 'email_error',
        message: `Error sending ${group.language} notifications for ${site.name}`,
        details: error instanceof Error ? error.message : 'Unknown error',
        siteId: site.id,
        siteName: site.name,
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  async testEmailConfiguration(): Promise<{ success: boolean; message: string }> {
    if (!emailService.isConfigured()) {
      return {
        success: false,
        message: 'Email is not configured. Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN on the server.'
      };
    }

    const user = await storage.getFirstUser();
    if (!user?.contactEmail) {
      return {
        success: false,
        message: 'No email address found in user profile.'
      };
    }

    try {
      const result = await emailService.sendEmail({
        to: [{ email: user.contactEmail, name: user.username }],
        from: {
          email: user.contactEmail,
          name: user.organizationName || 'LinguaLens'
        },
        subject: 'LinguaLens - Email Configuration Test',
        html: `
          <html>
            <body style="font-family: sans-serif; padding: 20px;">
              <h1>Email Test Successful!</h1>
              <p>Your LinguaLens email notifications are properly configured via Gmail.</p>
              <p>You will receive change notifications at this email address.</p>
            </body>
          </html>
        `
      });

      if (result.success) {
        return {
          success: true,
          message: `Test email sent successfully to ${user.contactEmail}`
        };
      } else {
        return {
          success: false,
          message: result.error || 'Failed to send test email'
        };
      }
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }
}

export const notificationService = new NotificationService();
