import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateTagInput } from '@radhix/validation';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class TagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async list() {
    const tags = await this.prisma.tag.findMany({
      include: {
        _count: { select: { contacts: true } },
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return tags.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      color: t.color,
      description: t.description,
      isSystem: t.isSystem,
      contactCount: t._count.contacts,
      createdAt: t.createdAt,
    }));
  }

  async create(input: CreateTagInput, userId: string) {
    const slug = input.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    const existing = await this.prisma.tag.findFirst({
      where: { OR: [{ name: input.name }, { slug }] },
    });
    if (existing) {
      throw new ConflictException(`Tag "${input.name}" already exists`);
    }

    const tag = await this.prisma.tag.create({
      data: {
        name: input.name,
        slug,
        color: input.color,
        description: input.description || null,
        isSystem: false,
      },
    });

    await this.auditService.log({
      userId,
      action: 'TAG_CREATED',
      resource: 'tags',
      resourceId: tag.id,
      summary: `Created contact tag "${tag.name}"`,
    });

    return tag;
  }

  async update(id: string, input: Partial<CreateTagInput>, userId: string) {
    const existing = await this.prisma.tag.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Tag not found');

    const updated = await this.prisma.tag.update({
      where: { id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.color ? { color: input.color } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
      },
    });

    await this.auditService.log({
      userId,
      action: 'TAG_UPDATED',
      resource: 'tags',
      resourceId: id,
      summary: `Updated contact tag "${updated.name}"`,
    });

    return updated;
  }

  async remove(id: string, userId: string) {
    const existing = await this.prisma.tag.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Tag not found');

    await this.prisma.tag.delete({ where: { id } });
    await this.auditService.log({
      userId,
      action: 'TAG_DELETED',
      resource: 'tags',
      resourceId: id,
      summary: `Deleted contact tag "${existing.name}"`,
    });

    return { deleted: true, id };
  }
}
