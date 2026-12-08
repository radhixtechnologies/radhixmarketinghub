import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { ChannelType, RecipientStatus } from '@prisma/client';
import { CryptoService } from '../src/common/crypto.service';
import { EligibilityService } from '../src/contacts/eligibility.service';
import { MetaCloudApiService } from '../src/whatsapp/meta-cloud-api.service';
import { WhatsAppCampaignsService } from '../src/whatsapp/whatsapp-campaigns.service';
import { WhatsAppInboxService } from '../src/whatsapp/whatsapp-inbox.service';
import { WebhooksService } from '../src/webhooks/webhooks.service';

describe('Phase 3 Meta WhatsApp Cloud API, Webhooks & 24h Inbox', () => {
  const configService = new ConfigService({
    ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    META_WEBHOOK_VERIFY_TOKEN: 'radhix-meta-verify-secret',
  });
  const cryptoService = new CryptoService(configService);
  const metaApi = new MetaCloudApiService();

  it('verifies X-Hub-Signature-256 HMAC signatures accurately', () => {
    const rawBody = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account' }));
    const secret = 'my-meta-app-secret';
    const validSig = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;

    expect(metaApi.verifyWebhookSignature(rawBody, validSig, secret)).toBe(true);
    expect(metaApi.verifyWebhookSignature(rawBody, 'sha256=badhash', secret)).toBe(false);
  });

  it('enforces Meta webhook verify token challenge', async () => {
    const mockPrisma = {
      whatsAppAccount: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new WebhooksService(
      mockPrisma as never,
      configService,
      cryptoService,
      metaApi,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const challenge = await service.verifyMetaChallenge({
      mode: 'subscribe',
      verifyToken: 'radhix-meta-verify-secret',
      challenge: 'challenge-12345',
    });
    expect(challenge).toBe('challenge-12345');

    await expect(
      service.verifyMetaChallenge({
        mode: 'subscribe',
        verifyToken: 'wrong-token',
        challenge: 'challenge-12345',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('handles out-of-order Meta webhook status updates monotonically and triggers STOP opt-out', async () => {
    const campaignsService = new WhatsAppCampaignsService(
      {} as never,
      {} as never,
      {} as never,
      metaApi,
      {} as never,
      cryptoService,
      {} as never,
      {} as never,
    );

    // Monotonic status check: READ must not downgrade back to SENT
    expect(campaignsService.canAdvanceStatus(RecipientStatus.SENT, RecipientStatus.DELIVERED)).toBe(true);
    expect(campaignsService.canAdvanceStatus(RecipientStatus.READ, RecipientStatus.SENT)).toBe(false);

    const suppressionMock = { suppressIdentifier: vi.fn().mockResolvedValue({}) };
    const recipientUpdateMock = vi.fn().mockResolvedValue({});
    const mockPrisma = {
      whatsAppAccount: {
        findUnique: vi.fn().mockResolvedValue({ id: 'wa-acc-1', phoneNumberId: '123456' }),
      },
      campaignRecipient: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'rec-1',
          status: RecipientStatus.READ,
          providerMessageId: 'wamid.111',
        }),
        update: recipientUpdateMock,
      },
      messageEvent: { create: vi.fn().mockResolvedValue({}) },
      whatsAppMessage: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'msg-1', body: 'STOP' }),
      },
      contact: {
        findFirst: vi.fn().mockResolvedValue({ id: 'c1', firstName: 'Rohan' }),
      },
      whatsAppConversation: {
        upsert: vi.fn().mockResolvedValue({ id: 'conv-1' }),
      },
    };

    const webhooksService = new WebhooksService(
      mockPrisma as never,
      configService,
      cryptoService,
      metaApi,
      {} as never,
      new EligibilityService({} as never),
      suppressionMock as never,
      campaignsService,
      { notifyRoleCodes: vi.fn().mockResolvedValue(undefined) } as never,
      { emitToOrg: vi.fn() } as never,
    );

    await webhooksService.processMetaPayload({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: '123456' },
                statuses: [{ id: 'wamid.111', status: 'sent', timestamp: '1700000000' }],
                messages: [
                  {
                    id: 'wamid.in.1',
                    from: '919876543210',
                    timestamp: '1700000100',
                    type: 'text',
                    text: { body: 'STOP' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    // Late "sent" callback must NOT downgrade already-READ recipient
    expect(recipientUpdateMock).not.toHaveBeenCalled();
    // Inbound "STOP" message must automatically suppress WhatsApp identifier
    expect(suppressionMock.suppressIdentifier).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: ChannelType.WHATSAPP,
        identifier: '+919876543210',
      }),
    );
  });

  it('rejects free-form inbox replies outside 24-hour customer service window', async () => {
    const oldInbound = new Date(Date.now() - 26 * 60 * 60 * 1000);
    const mockPrisma = {
      whatsAppConversation: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'conv-old',
          accountId: 'wa-1',
          customerPhone: '+919876543210',
          lastInboundAt: oldInbound,
          contact: {},
        }),
      },
    };

    const inbox = new WhatsAppInboxService(
      mockPrisma as never,
      {} as never,
      metaApi,
      { emitToOrg: vi.fn() } as never,
    );

    await expect(
      inbox.reply(
        'conv-old',
        { mode: 'TEXT', text: 'Hello after 26 hours', variables: {} },
        { id: 'u1' } as never,
      ),
    ).rejects.toThrow(UnprocessableEntityException);
  });
});
