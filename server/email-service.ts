// Gmail integration via Replit connector (connection:conn_google-mail)
import { google } from 'googleapis';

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

let connectionSettings: any;

async function getAccessToken() {
  if (connectionSettings && connectionSettings.settings.expires_at && new Date(connectionSettings.settings.expires_at).getTime() > Date.now()) {
    return connectionSettings.settings.access_token;
  }

  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? 'repl ' + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
    ? 'depl ' + process.env.WEB_REPL_RENEWAL
    : null;

  if (!xReplitToken) {
    throw new Error('X_REPLIT_TOKEN not found for repl/depl');
  }

  const response = await fetch(
    'https://' + hostname + '/api/v2/connection?include_secrets=true&connector_names=google-mail',
    {
      headers: {
        'Accept': 'application/json',
        'X_REPLIT_TOKEN': xReplitToken
      }
    }
  );

  const data = await response.json();
  connectionSettings = data.items?.[0];

  if (!connectionSettings) {
    console.error('Gmail connector response:', JSON.stringify(data).substring(0, 500));
    throw new Error('Gmail not connected. Please set up the Gmail connector in Replit.');
  }

  const accessToken = connectionSettings.settings?.access_token 
    || connectionSettings.settings?.oauth?.credentials?.access_token;

  if (!accessToken) {
    console.error('Gmail settings keys:', Object.keys(connectionSettings.settings || {}));
    throw new Error('Gmail access token not found in connector settings');
  }
  return accessToken;
}

async function getGmailClient() {
  const accessToken = await getAccessToken();
  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({ access_token: accessToken });
  return google.gmail({ version: 'v1', auth: oauth2Client });
}

function buildRawEmail(params: SendEmailParams): string {
  const toAddresses = params.to.map(r => r.name ? `"${r.name}" <${r.email}>` : r.email).join(', ');
  const fromAddress = params.from.name ? `"${params.from.name}" <${params.from.email}>` : params.from.email;
  const boundary = 'boundary_' + Date.now().toString(36);

  const lines = [
    `From: ${fromAddress}`,
    `To: ${toAddresses}`,
    `Subject: =?UTF-8?B?${Buffer.from(params.subject).toString('base64')}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.text || params.subject).toString('base64'),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(params.html).toString('base64'),
    '',
    `--${boundary}--`
  ];

  const rawMessage = lines.join('\r\n');
  return Buffer.from(rawMessage)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

class EmailService {
  async sendEmail(params: SendEmailParams): Promise<{ success: boolean; messageId?: string; error?: string }> {
    try {
      const gmail = await getGmailClient();
      const raw = buildRawEmail(params);

      const result = await gmail.users.messages.send({
        userId: 'me',
        requestBody: { raw }
      });

      return {
        success: true,
        messageId: result.data.id || undefined
      };
    } catch (error: any) {
      console.error('Gmail send error:', error?.message || error);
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
    return !!(process.env.REPLIT_CONNECTORS_HOSTNAME && (process.env.REPL_IDENTITY || process.env.WEB_REPL_RENEWAL));
  }
}

export const emailService = new EmailService();
