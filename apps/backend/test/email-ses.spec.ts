import { describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { ChannelType, RecipientStatus, SuppressionReason } from '@prisma/client';
import { CryptoService } from '../src/common/crypto.service';
import { READY_MADE_EMAIL_TEMPLATES } from '../src/email/default-email-templates';
import { SesV2Service } from '../src/email/ses-v2.service';
import { MetaCloudApiService } from '../src/whatsapp/meta-cloud-api.service';
import { WhatsAppCampaignsService } from '../src/whatsapp/whatsapp-campaigns.service';
import { WebhooksService } from '../src/webhooks/webhooks.service';

describe('Phase 4 Amazon SES, Email Rendering & Bounce/Complaint Suppression', () => {
  const configService = new ConfigService({
    CSRF_SECRET: 'radhix-test-csrf-secret-key',
    API_URL: 'http://localhost:4000',
  });
  const sesService = new SesV2Service(configService);
  const cryptoService = new CryptoService(configService);

  it('provides all 10 ready-made Radhix email templates with unsubscribe links', () => {
    expect(READY_MADE_EMAIL_TEMPLATES).toHaveLength(10);
    for (const tpl of READY_MADE_EMAIL_TEMPLATES) {
      expect(tpl.htmlContent).toContain('{{unsubscribe_url}}');
    }
  });

  it('escapes user-controlled variables and sanitizes XSS from HTML emails', () => {
    const token = sesService.signUnsubscribeToken({
      contactId: 'c1',
      email: 'client@acme.in',
      campaignId: 'camp-1',
    });
    const unsubUrl = sesService.buildUnsubscribeUrl(token);

    const rendered = sesService.renderPersonalizedContent({
      subject: 'Offer for {{company_name|Your Company}}',
      htmlContent:
        '<p>Hello {{first_name}}</p><script>alert(1)</script><a href="https://radhix.com">Visit</a>',
      unsubscribeUrl: unsubUrl,
      utmParams: { source: 'email', medium: 'campaign', campaign: 'launch' },
      contact: {
        firstName: '<img src=x onerror=alert(1)>',
        companyName: 'Acme Corp',
      },
    });

    expect(rendered.subject).toBe('Offer for Acme Corp');
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(rendered.html).toContain('utm_campaign=launch');
    expect(rendered.html).toContain(unsubUrl);
  });

  it('verifies signed unsubscribe tokens and rejects tampered tokens', () => {
    const token = sesService.signUnsubscribeToken({
      contactId: 'c-99',
      email: 'user@example.com',
      campaignId: 'camp-9',
    });
    expect(sesService.verifyUnsubscribeToken(token)).toEqual({
      contactId: 'c-99',
      email: 'user@example.com',
      campaignId: 'camp-9',
    });
    expect(sesService.verifyUnsubscribeToken(`${token}tampered`)).toBeNull();
  });

  it('processes SES Permanent Bounce and Complaint notifications to suppress contacts automatically', async () => {
    const suppressionMock = { suppressIdentifier: vi.fn().mockResolvedValue({}) };
    const recipientUpdateMock = vi.fn().mockResolvedValue({});
    const emailEventCreateMock = vi.fn().mockResolvedValue({});

    const mockPrisma = {
      campaignRecipient: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'rec-e1',
          contactId: 'c-10',
          status: RecipientStatus.SENT,
        }),
        update: recipientUpdateMock,
      },
      emailEvent: { create: emailEventCreateMock },
    };

    const campaignsService = new WhatsAppCampaignsService(
      {} as never,
      {} as never,
      {} as never,
      new MetaCloudApiService(),
      {} as never,
      cryptoService,
      {} as never,
      {} as never,
    );

    const webhooks = new WebhooksService(
      mockPrisma as never,
      configService,
      cryptoService,
      new MetaCloudApiService(),
      {} as never,
      {} as never,
      suppressionMock as never,
      campaignsService,
      {} as never,
      {} as never,
    );

    await webhooks.processSesPayload({
      eventType: 'Bounce',
      mail: { messageId: 'ses-msg-1', timestamp: '2026-12-07T06:00:00Z' },
      bounce: {
        bounceType: 'Permanent',
        bounceSubType: 'General',
        bouncedRecipients: [{ emailAddress: 'hardbounce@company.in' }],
      },
    });

    expect(emailEventCreateMock).toHaveBeenCalled();
    expect(recipientUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: RecipientStatus.BOUNCED,
          isPermanentFailure: true,
        }),
      }),
    );
    expect(suppressionMock.suppressIdentifier).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: ChannelType.EMAIL,
        identifier: 'hardbounce@company.in',
        reason: SuppressionReason.HARD_BOUNCE,
      }),
    );

    await webhooks.processSesPayload({
      eventType: 'Complaint',
      mail: { messageId: 'ses-msg-1', timestamp: '2026-12-07T06:05:00Z' },
      complaint: {
        complaintFeedbackType: 'abuse',
        complainedRecipients: [{ emailAddress: 'complainer@company.in' }],
      },
    });

    expect(suppressionMock.suppressIdentifier).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: ChannelType.EMAIL,
        identifier: 'complainer@company.in',
        reason: SuppressionReason.COMPLAINT,
      }),
    );
  });

  it('parses text/plain SNS SubscriptionConfirmation strings and confirms amazonaws URLs', async () => {
    const getSpy = vi.spyOn(axios, 'get').mockResolvedValueOnce({ status: 200 } as never);
    const campaignsService = new WhatsAppCampaignsService(
      {} as never,
      {} as never,
      {} as never,
      new MetaCloudApiService(),
      {} as never,
      cryptoService,
      {} as never,
      {} as never,
    );
    const webhooks = new WebhooksService(
      {} as never,
      configService,
      cryptoService,
      new MetaCloudApiService(),
      {} as never,
      {} as never,
      {} as never,
      campaignsService,
      {} as never,
      {} as never,
    );

    const payload = JSON.stringify({
      Type: 'SubscriptionConfirmation',
      SubscribeURL: 'https://sns.ap-southeast-2.amazonaws.com/?Action=ConfirmSubscription&Token=abc',
    });

    const result = await webhooks.ingestSesSnsWebhook(payload);
    expect(result).toEqual({ status: 'subscription_confirmed' });
    expect(getSpy).toHaveBeenCalledWith(
      'https://sns.ap-southeast-2.amazonaws.com/?Action=ConfirmSubscription&Token=abc',
      { timeout: 10000 },
    );

    await expect(webhooks.ingestSesSnsWebhook('')).rejects.toThrow(BadRequestException);
    getSpy.mockRestore();
  });
});
