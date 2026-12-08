import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { UpsertWhatsAppAccountInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { MetaCloudApiService } from './meta-cloud-api.service';

@Injectable()
export class WhatsAppAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: CryptoService,
    private readonly metaApi: MetaCloudApiService,
    private readonly auditService: AuditService,
  ) {}

  async list() {
    const accounts = await this.prisma.whatsAppAccount.findMany({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return accounts.map((acc) => this.serializeSafeAccount(acc));
  }

  async createOrUpdate(input: UpsertWhatsAppAccountInput, userId: string) {
    const existing = await this.prisma.whatsAppAccount.findUnique({
      where: { phoneNumberId: input.phoneNumberId },
    });

    if (!existing && !input.accessToken) {
      throw new BadRequestException('Meta Access Token is required for a new account');
    }

    const accessTokenEnc = input.accessToken
      ? this.cryptoService.encrypt(input.accessToken)
      : existing!.accessTokenEnc;

    const metaAppSecretEnc = input.metaAppSecret
      ? this.cryptoService.encrypt(input.metaAppSecret)
      : existing?.metaAppSecretEnc || null;

    if (input.isDefault) {
      await this.prisma.whatsAppAccount.updateMany({
        data: { isDefault: false },
      });
    }

    const account = existing
      ? await this.prisma.whatsAppAccount.update({
          where: { id: existing.id },
          data: {
            name: input.name,
            metaAppId: input.metaAppId || existing.metaAppId,
            metaAppSecretEnc,
            wabaId: input.wabaId,
            accessTokenEnc,
            graphApiVersion: input.graphApiVersion,
            webhookVerifyToken: input.webhookVerifyToken || existing.webhookVerifyToken,
            isDefault: input.isDefault,
            isActive: true,
          },
        })
      : await this.prisma.whatsAppAccount.create({
          data: {
            name: input.name,
            metaAppId: input.metaAppId || null,
            metaAppSecretEnc,
            wabaId: input.wabaId,
            phoneNumberId: input.phoneNumberId,
            accessTokenEnc,
            graphApiVersion: input.graphApiVersion,
            webhookVerifyToken: input.webhookVerifyToken || null,
            connectionStatus: 'NOT_TESTED',
            webhookStatus: input.webhookVerifyToken ? 'CONFIGURED' : 'NOT_CONFIGURED',
            isDefault: input.isDefault,
            isActive: true,
          },
        });

    await this.auditService.log({
      userId,
      action: 'WHATSAPP_ACCOUNT_SAVED',
      resource: 'whatsapp',
      resourceId: account.id,
      summary: `Saved Meta WhatsApp Business account ${account.name} (${account.phoneNumberId})`,
    });

    return this.serializeSafeAccount(account);
  }

  async testConnection(id: string, userId: string) {
    const account = await this.prisma.whatsAppAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundException('WhatsApp account not found');

    const accessToken = this.cryptoService.decrypt(account.accessTokenEnc);
    const result = await this.metaApi.testConnection({
      graphApiVersion: account.graphApiVersion,
      wabaId: account.wabaId,
      phoneNumberId: account.phoneNumberId,
      accessToken,
    });

    const updated = await this.prisma.whatsAppAccount.update({
      where: { id },
      data: {
        connectionStatus: result.connected ? 'CONNECTED' : 'ERROR',
        displayPhoneNumber: result.displayPhoneNumber || account.displayPhoneNumber,
        verifiedName: result.verifiedName || account.verifiedName,
        qualityRating: result.qualityRating || account.qualityRating,
        messagingLimitTier: result.messagingLimitTier || account.messagingLimitTier,
        lastTestedAt: new Date(),
        lastError: result.connected ? null : result.errorMessage || 'Connection failed',
      },
    });

    await this.auditService.log({
      userId,
      action: 'WHATSAPP_CONNECTION_TESTED',
      resource: 'whatsapp',
      resourceId: id,
      summary: `Tested Meta WhatsApp connection: ${updated.connectionStatus}`,
    });

    return {
      ...this.serializeSafeAccount(updated),
      testResult: result,
    };
  }

  async disconnect(id: string, userId: string) {
    const account = await this.prisma.whatsAppAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundException('WhatsApp account not found');

    const updated = await this.prisma.whatsAppAccount.update({
      where: { id },
      data: {
        connectionStatus: 'DISCONNECTED',
        isActive: false,
      },
    });

    await this.auditService.log({
      userId,
      action: 'WHATSAPP_ACCOUNT_DISCONNECTED',
      resource: 'whatsapp',
      resourceId: id,
      summary: `Disconnected WhatsApp Business account ${account.name}`,
    });

    return this.serializeSafeAccount(updated);
  }

  async getDecryptedCredentials(id: string) {
    const account = await this.prisma.whatsAppAccount.findUnique({ where: { id } });
    if (!account || !account.isActive) {
      throw new NotFoundException('Active WhatsApp account not found');
    }
    return {
      account,
      accessToken: this.cryptoService.decrypt(account.accessTokenEnc),
      appSecret: account.metaAppSecretEnc
        ? this.cryptoService.decrypt(account.metaAppSecretEnc)
        : undefined,
    };
  }

  private serializeSafeAccount(acc: {
    id: string;
    name: string;
    metaAppId: string | null;
    metaAppSecretEnc: string | null;
    wabaId: string;
    phoneNumberId: string;
    displayPhoneNumber: string | null;
    verifiedName: string | null;
    accessTokenEnc: string;
    graphApiVersion: string;
    webhookVerifyToken: string | null;
    webhookStatus: string;
    connectionStatus: string;
    qualityRating: string | null;
    messagingLimitTier: string | null;
    lastTestedAt: Date | null;
    lastError: string | null;
    isActive: boolean;
    isDefault: boolean;
    createdAt: Date;
    updatedAt: Date;
  }) {
    let maskedToken = '****';
    try {
      maskedToken = this.cryptoService.maskSecret(
        this.cryptoService.decrypt(acc.accessTokenEnc),
      );
    } catch {
      maskedToken = '****';
    }

    return {
      id: acc.id,
      name: acc.name,
      metaAppId: acc.metaAppId,
      hasAppSecret: Boolean(acc.metaAppSecretEnc),
      hasAccessToken: Boolean(acc.accessTokenEnc),
      maskedAccessToken: maskedToken,
      wabaId: acc.wabaId,
      phoneNumberId: acc.phoneNumberId,
      displayPhoneNumber: acc.displayPhoneNumber,
      verifiedName: acc.verifiedName,
      graphApiVersion: acc.graphApiVersion,
      hasWebhookVerifyToken: Boolean(acc.webhookVerifyToken),
      webhookStatus: acc.webhookStatus,
      connectionStatus: acc.connectionStatus,
      qualityRating: acc.qualityRating,
      messagingLimitTier: acc.messagingLimitTier,
      lastTestedAt: acc.lastTestedAt,
      lastError: acc.lastError,
      isActive: acc.isActive,
      isDefault: acc.isDefault,
      createdAt: acc.createdAt,
      updatedAt: acc.updatedAt,
    };
  }
}
