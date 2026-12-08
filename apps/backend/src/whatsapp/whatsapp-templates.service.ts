import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { MetaCloudApiService } from './meta-cloud-api.service';
import { WhatsAppAccountsService } from './whatsapp-accounts.service';

@Injectable()
export class WhatsAppTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountsService: WhatsAppAccountsService,
    private readonly metaApi: MetaCloudApiService,
    private readonly auditService: AuditService,
  ) {}

  async list(params: { accountId?: string; status?: string; search?: string }) {
    const where: Prisma.WhatsAppTemplateWhereInput = {
      ...(params.accountId ? { accountId: params.accountId } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.search
        ? {
            OR: [
              { name: { contains: params.search, mode: 'insensitive' } },
              { bodyText: { contains: params.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    return this.prisma.whatsAppTemplate.findMany({
      where,
      include: {
        account: { select: { id: true, name: true, displayPhoneNumber: true } },
      },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });
  }

  async syncFromMeta(accountId: string, userId: string) {
    const { account, accessToken } = await this.accountsService.getDecryptedCredentials(accountId);
    let templates;
    try {
      templates = await this.metaApi.fetchTemplates({
        graphApiVersion: account.graphApiVersion,
        wabaId: account.wabaId,
        accessToken,
      });
    } catch (err) {
      const info = this.metaApi.extractMetaError(err);
      throw new BadRequestException(`Meta template sync failed: ${info.message}`);
    }

    const now = new Date();
    for (const tpl of templates) {
      await this.prisma.whatsAppTemplate.upsert({
        where: {
          accountId_name_language: {
            accountId: account.id,
            name: tpl.name,
            language: tpl.language,
          },
        },
        update: {
          metaTemplateId: tpl.metaTemplateId,
          category: tpl.category,
          status: tpl.status,
          qualityScore: tpl.qualityScore || null,
          headerType: tpl.headerType || null,
          headerContent: tpl.headerContent || null,
          bodyText: tpl.bodyText,
          footerText: tpl.footerText || null,
          buttons: (tpl.buttons as Prisma.InputJsonValue) ?? undefined,
          components: tpl.components as unknown as Prisma.InputJsonValue,
          variablesCount: tpl.variablesCount,
          lastSyncedAt: now,
        },
        create: {
          accountId: account.id,
          metaTemplateId: tpl.metaTemplateId,
          name: tpl.name,
          language: tpl.language,
          category: tpl.category,
          status: tpl.status,
          qualityScore: tpl.qualityScore || null,
          headerType: tpl.headerType || null,
          headerContent: tpl.headerContent || null,
          bodyText: tpl.bodyText,
          footerText: tpl.footerText || null,
          buttons: (tpl.buttons as Prisma.InputJsonValue) ?? undefined,
          components: tpl.components as unknown as Prisma.InputJsonValue,
          variablesCount: tpl.variablesCount,
          lastSyncedAt: now,
        },
      });
    }

    await this.auditService.log({
      userId,
      action: 'WHATSAPP_TEMPLATES_SYNCED',
      resource: 'whatsapp',
      resourceId: accountId,
      summary: `Synchronized ${templates.length} WhatsApp template(s) from Meta`,
    });

    return { syncedCount: templates.length };
  }
}
