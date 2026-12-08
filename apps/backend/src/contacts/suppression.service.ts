import { BadRequestException, Injectable } from '@nestjs/common';
import { ChannelType, ConsentStatus, Prisma, SuppressionReason } from '@prisma/client';
import { AddSuppressionInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { EligibilityService } from './eligibility.service';

@Injectable()
export class SuppressionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
    private readonly auditService: AuditService,
  ) {}

  async list(params: {
    page: number;
    limit: number;
    channel?: ChannelType;
    reason?: SuppressionReason;
    search?: string;
  }) {
    const where: Prisma.SuppressionEntryWhereInput = {
      isActive: true,
      ...(params.channel ? { channel: params.channel } : {}),
      ...(params.reason ? { reason: params.reason } : {}),
      ...(params.search
        ? {
            OR: [
              { identifier: { contains: params.search, mode: 'insensitive' } },
              { source: { contains: params.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.suppressionEntry.findMany({
        where,
        include: {
          contact: {
            select: { id: true, firstName: true, lastName: true, companyName: true },
          },
        },
        orderBy: { suppressedAt: 'desc' },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      this.prisma.suppressionEntry.count({ where }),
    ]);

    return {
      items,
      meta: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / params.limit)),
      },
    };
  }

  async suppressIdentifier(input: {
    channel: ChannelType;
    identifier: string;
    reason: SuppressionReason;
    source: string;
    contactId?: string | null;
    notes?: string;
    actorUserId?: string;
  }) {
    let canonical = input.identifier.trim();
    if (input.channel === ChannelType.EMAIL) {
      const norm = this.eligibilityService.normalizeEmail(canonical);
      if (!norm.valid || !norm.normalized) {
        throw new BadRequestException(norm.error || 'Invalid email address');
      }
      canonical = norm.normalized;
    } else {
      const norm = this.eligibilityService.normalizePhone(canonical);
      if (!norm.valid || !norm.e164) {
        throw new BadRequestException(norm.error || 'Invalid phone number');
      }
      canonical = norm.e164;
    }

    const matchedContact =
      input.contactId
        ? await this.prisma.contact.findUnique({ where: { id: input.contactId } })
        : await this.prisma.contact.findFirst({
            where:
              input.channel === ChannelType.EMAIL
                ? { normalizedEmail: canonical, deletedAt: null }
                : { normalizedPhone: canonical, deletedAt: null },
          });

    const entry = await this.prisma.$transaction(async (tx) => {
      const upserted = await tx.suppressionEntry.upsert({
        where: {
          channel_identifier: {
            channel: input.channel,
            identifier: canonical,
          },
        },
        update: {
          isActive: true,
          reason: input.reason,
          source: input.source,
          notes: input.notes || null,
          contactId: matchedContact?.id ?? null,
          suppressedAt: new Date(),
        },
        create: {
          channel: input.channel,
          identifier: canonical,
          contactId: matchedContact?.id ?? null,
          reason: input.reason,
          source: input.source,
          notes: input.notes || null,
          isActive: true,
        },
      });

      if (matchedContact) {
        await tx.contactConsent.upsert({
          where: {
            contactId_channel: {
              contactId: matchedContact.id,
              channel: input.channel,
            },
          },
          update: {
            status: ConsentStatus.OPTED_OUT,
            source: input.source,
            revokedAt: new Date(),
          },
          create: {
            contactId: matchedContact.id,
            channel: input.channel,
            status: ConsentStatus.OPTED_OUT,
            source: input.source,
            revokedAt: new Date(),
          },
        });

        await tx.contactActivity.create({
          data: {
            contactId: matchedContact.id,
            actorUserId: input.actorUserId ?? null,
            type: 'SUPPRESSION',
            title: `${input.channel} suppressed (${input.reason})`,
            description: `Identifier ${canonical} suppressed via ${input.source}`,
          },
        });
      }

      return upserted;
    });

    if (input.actorUserId) {
      await this.auditService.log({
        userId: input.actorUserId,
        action: 'SUPPRESSION_ADDED',
        resource: 'suppression',
        resourceId: entry.id,
        summary: `Suppressed ${input.channel} identifier ${canonical} (${input.reason})`,
      });
    }

    return entry;
  }

  async addManual(body: AddSuppressionInput, userId: string) {
    return this.suppressIdentifier({
      channel: body.channel as ChannelType,
      identifier: body.identifier,
      reason: body.reason as SuppressionReason,
      source: 'Manual Admin Entry',
      notes: body.notes || undefined,
      actorUserId: userId,
    });
  }
}
