import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GetAccountCommand,
  GetEmailIdentityCommand,
  ListEmailIdentitiesCommand,
  PutAccountSuppressionAttributesCommand,
  SESv2Client,
  SendEmailCommand,
} from '@aws-sdk/client-sesv2';
import * as crypto from 'crypto';
import sanitizeHtml from 'sanitize-html';

export interface SesConnectionTestResult {
  connected: boolean;
  productionAccess: boolean;
  max24HourSend: number;
  sentLast24Hours: number;
  maxSendRate: number;
  identityVerified: boolean;
  domainVerified: boolean;
  verifiedIdentities: string[];
  errorMessage?: string;
}

@Injectable()
export class SesV2Service {
  constructor(private readonly configService: ConfigService) {}

  createClient(creds: {
    awsRegion: string;
    awsAccessKeyId: string;
    awsSecretAccessKey: string;
  }): SESv2Client {
    return new SESv2Client({
      region: creds.awsRegion,
      credentials: {
        accessKeyId: creds.awsAccessKeyId,
        secretAccessKey: creds.awsSecretAccessKey,
      },
    });
  }

  async testConnection(creds: {
    awsRegion: string;
    awsAccessKeyId: string;
    awsSecretAccessKey: string;
    senderEmail: string;
  }): Promise<SesConnectionTestResult> {
    if (!creds.awsAccessKeyId || !creds.awsSecretAccessKey) {
      return {
        connected: false,
        productionAccess: false,
        max24HourSend: 0,
        sentLast24Hours: 0,
        maxSendRate: 0,
        identityVerified: false,
        domainVerified: false,
        verifiedIdentities: [],
        errorMessage: 'AWS Access Key ID and Secret Access Key are required',
      };
    }

    const client = this.createClient(creds);
    try {
      const [accountRes, identitiesRes] = await Promise.all([
        client.send(new GetAccountCommand({})),
        client.send(new ListEmailIdentitiesCommand({ PageSize: 100 })),
      ]);

      const verifiedIdentities = (identitiesRes.EmailIdentities || [])
        .filter((item) => item.VerificationStatus === 'SUCCESS')
        .map((item) => item.IdentityName || '')
        .filter(Boolean);

      const senderDomain = creds.senderEmail.split('@')[1]?.toLowerCase() || '';
      let identityVerified = verifiedIdentities.includes(creds.senderEmail.toLowerCase());
      let domainVerified = verifiedIdentities.includes(senderDomain);

      if (!identityVerified && creds.senderEmail) {
        try {
          const emailId = await client.send(
            new GetEmailIdentityCommand({ EmailIdentity: creds.senderEmail }),
          );
          identityVerified = Boolean(emailId.VerifiedForSendingStatus);
        } catch {
          // ignore if individual email identity not separately registered
        }
      }

      if (!domainVerified && senderDomain) {
        try {
          const domainId = await client.send(
            new GetEmailIdentityCommand({ EmailIdentity: senderDomain }),
          );
          domainVerified = Boolean(domainId.VerifiedForSendingStatus);
        } catch {
          // ignore
        }
      }

      return {
        connected: true,
        productionAccess: Boolean(accountRes.ProductionAccessEnabled),
        max24HourSend: accountRes.SendQuota?.Max24HourSend ?? 0,
        sentLast24Hours: accountRes.SendQuota?.SentLast24Hours ?? 0,
        maxSendRate: accountRes.SendQuota?.MaxSendRate ?? 0,
        identityVerified: identityVerified || domainVerified,
        domainVerified,
        verifiedIdentities,
      };
    } catch (error) {
      return {
        connected: false,
        productionAccess: false,
        max24HourSend: 0,
        sentLast24Hours: 0,
        maxSendRate: 0,
        identityVerified: false,
        domainVerified: false,
        verifiedIdentities: [],
        errorMessage: error instanceof Error ? error.message : 'Amazon SES connection failed',
      };
    }
  }

  async enableAccountSuppression(creds: {
    awsRegion: string;
    awsAccessKeyId: string;
    awsSecretAccessKey: string;
  }): Promise<void> {
    const client = this.createClient(creds);
    await client.send(
      new PutAccountSuppressionAttributesCommand({
        SuppressedReasons: ['BOUNCE', 'COMPLAINT'],
      }),
    );
  }

  async sendEmail(params: {
    awsRegion: string;
    awsAccessKeyId: string;
    awsSecretAccessKey: string;
    fromEmail: string;
    fromName: string;
    replyToEmail?: string | null;
    toEmail: string;
    subject: string;
    htmlBody: string;
    textBody: string;
    configurationSet?: string | null;
    unsubscribeUrl: string;
    tags?: Record<string, string>;
  }): Promise<{ messageId: string }> {
    const client = this.createClient({
      awsRegion: params.awsRegion,
      awsAccessKeyId: params.awsAccessKeyId,
      awsSecretAccessKey: params.awsSecretAccessKey,
    });

    const formattedFrom = params.fromName
      ? `"${params.fromName.replace(/"/g, '')}" <${params.fromEmail}>`
      : params.fromEmail;

    const command = new SendEmailCommand({
      FromEmailAddress: formattedFrom,
      Destination: {
        ToAddresses: [params.toEmail],
      },
      ...(params.replyToEmail ? { ReplyToAddresses: [params.replyToEmail] } : {}),
      ...(params.configurationSet
        ? { ConfigurationSetName: params.configurationSet }
        : {}),
      EmailTags: params.tags
        ? Object.entries(params.tags).map(([Name, Value]) => ({ Name, Value }))
        : undefined,
      Content: {
        Simple: {
          Subject: { Data: params.subject, Charset: 'UTF-8' },
          Body: {
            Html: { Data: params.htmlBody, Charset: 'UTF-8' },
            Text: { Data: params.textBody, Charset: 'UTF-8' },
          },
          Headers: [
            { Name: 'List-Unsubscribe', Value: `<${params.unsubscribeUrl}>` },
            { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' },
          ],
        },
      },
    });

    const response = await client.send(command);
    if (!response.MessageId) {
      throw new Error('Amazon SES did not return a MessageId');
    }
    return { messageId: response.MessageId };
  }

  sanitizeEmailHtml(rawHtml: string): string {
    return sanitizeHtml(rawHtml, {
      allowedTags: sanitizeHtml.defaults.allowedTags.concat([
        'img',
        'table',
        'thead',
        'tbody',
        'tfoot',
        'tr',
        'td',
        'th',
        'h1',
        'h2',
        'h3',
        'h4',
        'span',
        'div',
        'center',
        'hr',
      ]),
      allowedAttributes: {
        '*': ['style', 'class', 'align', 'valign', 'width', 'height', 'bgcolor', 'border', 'cellpadding', 'cellspacing'],
        a: ['href', 'target', 'rel', 'style'],
        img: ['src', 'alt', 'width', 'height', 'style'],
      },
      allowedSchemes: ['http', 'https', 'mailto'],
    });
  }

  renderPersonalizedContent(params: {
    subject: string;
    htmlContent: string;
    textContent?: string | null;
    unsubscribeUrl: string;
    utmParams?: { source?: string; medium?: string; campaign?: string };
    contact: {
      firstName?: string | null;
      lastName?: string | null;
      companyName?: string | null;
      email?: string | null;
      phone?: string | null;
      city?: string | null;
      interestedService?: string | null;
    };
  }): { subject: string; html: string; text: string } {
    const vars: Record<string, string> = {
      first_name: params.contact.firstName || 'Valued Client',
      last_name: params.contact.lastName || '',
      company_name: params.contact.companyName || 'your organization',
      email: params.contact.email || '',
      phone: params.contact.phone || '',
      city: params.contact.city || '',
      service: params.contact.interestedService || 'technology solutions',
    };

    const interpolatePlain = (template: string): string =>
      template.replace(/\{\{\s*([a-zA-Z0-9_]+)(?:\|([^}]*))?\s*\}\}/g, (_, key, fallback) => {
        if (key === 'unsubscribe_url') return params.unsubscribeUrl;
        const val = vars[key];
        if (val && val.trim()) return val;
        return fallback !== undefined ? fallback : '';
      });

    const interpolateEscapedHtml = (template: string): string =>
      template.replace(/\{\{\s*([a-zA-Z0-9_]+)(?:\|([^}]*))?\s*\}\}/g, (_, key, fallback) => {
        if (key === 'unsubscribe_url') return this.escapeHtml(params.unsubscribeUrl);
        const raw = vars[key];
        const chosen = raw && raw.trim() ? raw : fallback !== undefined ? fallback : '';
        return this.escapeHtml(chosen);
      });

    const sanitizedTemplate = this.sanitizeEmailHtml(params.htmlContent);
    let renderedHtml = interpolateEscapedHtml(sanitizedTemplate);

    if (params.utmParams?.campaign) {
      renderedHtml = this.appendUtmParams(renderedHtml, params.utmParams);
    }

    if (!renderedHtml.includes(params.unsubscribeUrl)) {
      renderedHtml += `<div style="margin-top:24px;padding-top:16px;border-top:1px solid #e5e7eb;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;text-align:center;">Sent by Radhix Technologies (Pvt Ltd) · <a href="${this.escapeHtml(
        params.unsubscribeUrl,
      )}" style="color:#4f46e5;">Unsubscribe from marketing emails</a></div>`;
    }

    const renderedSubject = interpolatePlain(params.subject);
    const plainFallback = renderedHtml
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const renderedText = params.textContent
      ? `${interpolatePlain(params.textContent)}\n\nUnsubscribe: ${params.unsubscribeUrl}`
      : `${plainFallback}\n\nUnsubscribe: ${params.unsubscribeUrl}`;

    return {
      subject: renderedSubject,
      html: renderedHtml,
      text: renderedText,
    };
  }

  signUnsubscribeToken(payload: {
    contactId: string;
    email: string;
    campaignId?: string;
  }): string {
    const secret =
      this.configService.get<string>('CSRF_SECRET') ||
      this.configService.get<string>('JWT_ACCESS_SECRET') ||
      'radhix-unsubscribe-secret';
    const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
    return `${data}.${sig}`;
  }

  verifyUnsubscribeToken(
    token: string,
  ): { contactId: string; email: string; campaignId?: string } | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const secret =
      this.configService.get<string>('CSRF_SECRET') ||
      this.configService.get<string>('JWT_ACCESS_SECRET') ||
      'radhix-unsubscribe-secret';
    const expectedSig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
    const bufA = Buffer.from(sig);
    const bufB = Buffer.from(expectedSig);
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      return null;
    }
    try {
      return JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    } catch {
      return null;
    }
  }

  buildUnsubscribeUrl(token: string): string {
    const apiBase =
      this.configService.get<string>('API_URL') || 'http://localhost:4000';
    return `${apiBase.replace(/\/$/, '')}/api/v1/email/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private appendUtmParams(
    html: string,
    utm: { source?: string; medium?: string; campaign?: string },
  ): string {
    return html.replace(/href="(https?:\/\/[^"]+)"/gi, (full, url: string) => {
      if (url.includes('/email/unsubscribe')) return full;
      try {
        const parsed = new URL(url);
        if (utm.source && !parsed.searchParams.has('utm_source')) {
          parsed.searchParams.set('utm_source', utm.source);
        }
        if (utm.medium && !parsed.searchParams.has('utm_medium')) {
          parsed.searchParams.set('utm_medium', utm.medium);
        }
        if (utm.campaign && !parsed.searchParams.has('utm_campaign')) {
          parsed.searchParams.set('utm_campaign', utm.campaign);
        }
        return `href="${parsed.toString()}"`;
      } catch {
        return full;
      }
    });
  }
}
