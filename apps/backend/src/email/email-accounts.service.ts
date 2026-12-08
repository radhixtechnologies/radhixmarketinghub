import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { RoleCode } from '@radhix/shared-types';
import { UpsertEmailAccountInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SesV2Service } from './ses-v2.service';

@Injectable()
export class EmailAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: CryptoService,
    private readonly sesService: SesV2Service,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async list() {
    const accounts = await this.prisma.emailAccount.findMany({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return accounts.map((acc) => this.serializeSafe(acc));
  }

  async createOrUpdate(input: UpsertEmailAccountInput, userId: string) {
    const existing = await this.prisma.emailAccount.findFirst({
      where: { senderEmail: input.senderEmail },
    });

    if (!existing && (!input.awsAccessKeyId || !input.awsSecretAccessKey)) {
      throw new BadRequestException(
        'AWS Access Key ID and Secret Access Key are required for new SES configuration',
      );
    }

    const awsAccessKeyIdEnc = input.awsAccessKeyId
      ? this.cryptoService.encrypt(input.awsAccessKeyId)
      : existing!.awsAccessKeyIdEnc;

    const awsSecretAccessKeyEnc = input.awsSecretAccessKey
      ? this.cryptoService.encrypt(input.awsSecretAccessKey)
      : existing!.awsSecretAccessKeyEnc;

    if (input.isDefault) {
      await this.prisma.emailAccount.updateMany({ data: { isDefault: false } });
    }

    const account = existing
      ? await this.prisma.emailAccount.update({
          where: { id: existing.id },
          data: {
            name: input.name,
            awsRegion: input.awsRegion,
            awsAccessKeyIdEnc,
            awsSecretAccessKeyEnc,
            senderName: input.senderName,
            replyToEmail: input.replyToEmail || null,
            configurationSet: input.configurationSet || null,
            snsTopicArn: input.snsTopicArn || null,
            isDefault: input.isDefault,
            isActive: true,
          },
        })
      : await this.prisma.emailAccount.create({
          data: {
            name: input.name,
            awsRegion: input.awsRegion,
            awsAccessKeyIdEnc,
            awsSecretAccessKeyEnc,
            senderEmail: input.senderEmail,
            senderName: input.senderName,
            replyToEmail: input.replyToEmail || null,
            configurationSet: input.configurationSet || null,
            snsTopicArn: input.snsTopicArn || null,
            connectionStatus: 'NOT_TESTED',
            isDefault: input.isDefault,
            isActive: true,
          },
        });

    await this.auditService.log({
      userId,
      action: 'EMAIL_ACCOUNT_SAVED',
      resource: 'email',
      resourceId: account.id,
      summary: `Saved Amazon SES account ${account.name} (${account.senderEmail})`,
    });

    return this.serializeSafe(account);
  }

  async testConnection(id: string, userId: string) {
    const account = await this.prisma.emailAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundException('Email account not found');

    const awsAccessKeyId = this.cryptoService.decrypt(account.awsAccessKeyIdEnc);
    const awsSecretAccessKey = this.cryptoService.decrypt(account.awsSecretAccessKeyEnc);

    const result = await this.sesService.testConnection({
      awsRegion: account.awsRegion,
      awsAccessKeyId,
      awsSecretAccessKey,
      senderEmail: account.senderEmail,
    });

    const updated = await this.prisma.emailAccount.update({
      where: { id },
      data: {
        connectionStatus: result.connected ? 'CONNECTED' : 'ERROR',
        productionAccess: result.productionAccess,
        domainVerified: result.domainVerified,
        identityVerified: result.identityVerified,
        max24HourSend: result.max24HourSend,
        sentLast24Hours: result.sentLast24Hours,
        maxSendRate: result.maxSendRate,
        lastTestedAt: new Date(),
        lastError: result.connected ? null : result.errorMessage || 'SES test failed',
      },
    });

    if (
      result.connected &&
      result.max24HourSend > 0 &&
      result.sentLast24Hours / result.max24HourSend >= 0.8
    ) {
      await this.notificationsService.notifyRoleCodes([RoleCode.SUPER_ADMIN], {
        type: NotificationType.SES_QUOTA_WARNING,
        title: 'Amazon SES 24h Quota Warning',
        message: `SES 24h sending reached ${result.sentLast24Hours}/${result.max24HourSend}.`,
        linkUrl: '/email/ses',
      });
    }

    await this.auditService.log({
      userId,
      action: 'EMAIL_CONNECTION_TESTED',
      resource: 'email',
      resourceId: id,
      summary: `Tested Amazon SES connection: ${updated.connectionStatus}`,
    });

    return {
      ...this.serializeSafe(updated),
      testResult: result,
    };
  }

  async enableAccountSuppression(id: string, userId: string) {
    const creds = await this.getDecryptedCredentials(id);
    await this.sesService.enableAccountSuppression(creds);

    await this.auditService.log({
      userId,
      action: 'SES_SUPPRESSION_CONFIGURED',
      resource: 'email',
      resourceId: id,
      summary: 'Enabled Amazon SES account-level suppression for BOUNCE and COMPLAINT',
    });

    return { enabled: true, suppressedReasons: ['BOUNCE', 'COMPLAINT'] };
  }

  async disconnect(id: string, userId: string) {
    const account = await this.prisma.emailAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundException('Email account not found');

    const updated = await this.prisma.emailAccount.update({
      where: { id },
      data: { connectionStatus: 'DISCONNECTED', isActive: false },
    });

    await this.auditService.log({
      userId,
      action: 'EMAIL_ACCOUNT_DISCONNECTED',
      resource: 'email',
      resourceId: id,
      summary: `Disconnected Amazon SES account ${account.name}`,
    });

    return this.serializeSafe(updated);
  }

  async getDecryptedCredentials(id: string) {
    const account = await this.prisma.emailAccount.findUnique({ where: { id } });
    if (!account || !account.isActive) {
      throw new NotFoundException('Active Amazon SES account not found');
    }
    return {
      account,
      awsRegion: account.awsRegion,
      awsAccessKeyId: this.cryptoService.decrypt(account.awsAccessKeyIdEnc),
      awsSecretAccessKey: this.cryptoService.decrypt(account.awsSecretAccessKeyEnc),
    };
  }

  private serializeSafe(acc: {
    id: string;
    name: string;
    awsRegion: string;
    awsAccessKeyIdEnc: string;
    senderEmail: string;
    senderName: string;
    replyToEmail: string | null;
    configurationSet: string | null;
    snsTopicArn: string | null;
    connectionStatus: string;
    productionAccess: boolean;
    domainVerified: boolean;
    identityVerified: boolean;
    max24HourSend: number | null;
    sentLast24Hours: number | null;
    maxSendRate: number | null;
    lastTestedAt: Date | null;
    lastError: string | null;
    isActive: boolean;
    isDefault: boolean;
    createdAt: Date;
    updatedAt: Date;
  }) {
    let maskedAccessKey = '****';
    try {
      maskedAccessKey = this.cryptoService.maskSecret(
        this.cryptoService.decrypt(acc.awsAccessKeyIdEnc),
      );
    } catch {
      maskedAccessKey = '****';
    }

    return {
      id: acc.id,
      name: acc.name,
      awsRegion: acc.awsRegion,
      maskedAccessKey,
      hasSecretKey: true,
      senderEmail: acc.senderEmail,
      senderName: acc.senderName,
      replyToEmail: acc.replyToEmail,
      configurationSet: acc.configurationSet,
      snsTopicArn: acc.snsTopicArn,
      connectionStatus: acc.connectionStatus,
      productionAccess: acc.productionAccess,
      domainVerified: acc.domainVerified,
      identityVerified: acc.identityVerified,
      max24HourSend: acc.max24HourSend,
      sentLast24Hours: acc.sentLast24Hours,
      maxSendRate: acc.maxSendRate,
      lastTestedAt: acc.lastTestedAt,
      lastError: acc.lastError,
      isActive: acc.isActive,
      isDefault: acc.isDefault,
      createdAt: acc.createdAt,
      updatedAt: acc.updatedAt,
    };
  }
}
