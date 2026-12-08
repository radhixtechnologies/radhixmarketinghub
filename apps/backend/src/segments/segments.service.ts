import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreateSegmentInput, SegmentFiltersInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { EligibilityService } from '../contacts/eligibility.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SegmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
    private readonly auditService: AuditService,
  ) {}

  async list() {
    const segments = await this.prisma.segment.findMany({
      orderBy: { createdAt: 'desc' },
    });

    return Promise.all(
      segments.map(async (seg) => {
        const where = this.eligibilityService.buildContactWhere(
          (seg.filters as SegmentFiltersInput) || {},
        );
        const liveCount = await this.prisma.contact.count({ where });
        return {
          ...seg,
          liveCount,
        };
      }),
    );
  }

  async previewCount(filters: SegmentFiltersInput) {
    const where = this.eligibilityService.buildContactWhere(filters);
    const [count, sample] = await Promise.all([
      this.prisma.contact.count({ where }),
      this.prisma.contact.findMany({
        where,
        take: 10,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          companyName: true,
          phone: true,
          email: true,
          leadStatus: true,
        },
      }),
    ]);
    return { count, sample };
  }

  async create(input: CreateSegmentInput, userId: string) {
    const existing = await this.prisma.segment.findUnique({
      where: { name: input.name },
    });
    if (existing) {
      throw new ConflictException(`Segment "${input.name}" already exists`);
    }

    const where = this.eligibilityService.buildContactWhere(input.filters);
    const cachedCount = await this.prisma.contact.count({ where });

    const segment = await this.prisma.segment.create({
      data: {
        name: input.name,
        description: input.description || null,
        filters: input.filters as Prisma.InputJsonValue,
        isDynamic: input.isDynamic,
        cachedCount,
      },
    });

    await this.auditService.log({
      userId,
      action: 'SEGMENT_CREATED',
      resource: 'segments',
      resourceId: segment.id,
      summary: `Created contact segment "${segment.name}" (${cachedCount} matching contacts)`,
    });

    return segment;
  }

  async update(id: string, input: Partial<CreateSegmentInput>, userId: string) {
    const existing = await this.prisma.segment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Segment not found');

    const filters = (input.filters || existing.filters) as SegmentFiltersInput;
    const cachedCount = await this.prisma.contact.count({
      where: this.eligibilityService.buildContactWhere(filters),
    });

    const updated = await this.prisma.segment.update({
      where: { id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.filters ? { filters: input.filters as Prisma.InputJsonValue } : {}),
        ...(input.isDynamic !== undefined ? { isDynamic: input.isDynamic } : {}),
        cachedCount,
      },
    });

    await this.auditService.log({
      userId,
      action: 'SEGMENT_UPDATED',
      resource: 'segments',
      resourceId: id,
      summary: `Updated contact segment "${updated.name}"`,
    });

    return updated;
  }

  async remove(id: string, userId: string) {
    const existing = await this.prisma.segment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Segment not found');

    await this.prisma.segment.delete({ where: { id } });
    await this.auditService.log({
      userId,
      action: 'SEGMENT_DELETED',
      resource: 'segments',
      resourceId: id,
      summary: `Deleted contact segment "${existing.name}"`,
    });
    return { deleted: true, id };
  }
}
