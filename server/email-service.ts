// Gmail API. Off Replit, authenticate with an OAuth refresh token (GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET /
// GMAIL_REFRESH_TOKEN). The Replit connector is only used when those are absent, during the migration.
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
let cachedSenderEmail: string | null = null;
let oauthClient: InstanceType<typeof google.auth.OAuth2> | null = null;

function hasOAuthCredentials(): boolean {
  return !!(process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.GMAIL_REFRESH_TOKEN);
}

function hasReplitConnector(): boolean {
  return !!(process.env.REPLIT_CONNECTORS_HOSTNAME && (process.env.REPL_IDENTITY || process.env.WEB_REPL_RENEWAL));
}

async function getReplitConnectorAccessToken() {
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
  if (hasOAuthCredentials()) {
    if (!oauthClient) {
      oauthClient = new google.auth.OAuth2(process.env.GMAIL_CLIENT_ID, process.env.GMAIL_CLIENT_SECRET);
      oauthClient.setCredentials({ refresh_token: process.env.GMAIL_REFRESH_TOKEN });
    }
    return google.gmail({ version: 'v1', auth: oauthClient });
  }

  const accessToken = await getReplitConnectorAccessToken();
  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({ access_token: accessToken });
  return google.gmail({ version: 'v1', auth: oauth2Client });
}

async function getAuthenticatedEmail(): Promise<string> {
  if (cachedSenderEmail) return cachedSenderEmail;
  try {
    const gmail = await getGmailClient();
    const profile = await gmail.users.getProfile({ userId: 'me' });
    cachedSenderEmail = profile.data.emailAddress || '';
    return cachedSenderEmail;
  } catch {
    return '';
  }
}

function formatDate(): string {
  return new Date().toUTCString();
}

// Header values must never carry CR/LF (header injection); display names are RFC 2047-encoded for non-ASCII.
function stripLineBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function formatAddress(email: string, name?: string): string {
  const address = stripLineBreaks(email);
  if (!name) return address;
  const encodedName = `=?UTF-8?B?${Buffer.from(stripLineBreaks(name)).toString('base64')}?=`;
  return `${encodedName} <${address}>`;
}

function buildRawEmail(params: SendEmailParams, senderEmail: string): string {
  const toAddresses = params.to.map(r => formatAddress(r.email, r.name)).join(', ');
  const fromAddress = formatAddress(senderEmail || params.from.email, params.from.name);
  const boundary = 'boundary_' + Date.now().toString(36);

  const lines = [
    `Date: ${formatDate()}`,
    `From: ${fromAddress}`,
    `To: ${toAddresses}`,
    `Subject: =?UTF-8?B?${Buffer.from(stripLineBreaks(params.subject)).toString('base64')}?=`,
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
      const senderEmail = await getAuthenticatedEmail();
      const raw = buildRawEmail(params, senderEmail);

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
    let sent = 0;
    let failed = 0;
    const errors: string[] = [];

    for (let i = 0; i < emails.length; i++) {
      const result = await this.sendEmail(emails[i]);
      if (result.success) {
        sent++;
      } else {
        failed++;
        errors.push(`Email ${i + 1}: ${result.error}`);
      }
      if (i < emails.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    return {
      success: sent > 0,
      sent,
      failed,
      errors
    };
  }

  isConfigured(): boolean {
    return hasOAuthCredentials() || hasReplitConnector();
  }
}

export const emailService = new EmailService();
