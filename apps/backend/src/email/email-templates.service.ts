import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UpsertEmailTemplateInput } from '@radhix/validation';
import * as fs from 'fs';
import * as path from 'path';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { READY_MADE_EMAIL_TEMPLATES } from './default-email-templates';
import { SesV2Service } from './ses-v2.service';

@Injectable()
export class EmailTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sesService: SesV2Service,
    private readonly auditService: AuditService,
  ) {}

  async list(search?: string, category?: string) {
    const where: Prisma.EmailTemplateWhereInput = {
      isActive: true,
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { subject: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    return this.prisma.emailTemplate.findMany({
      where,
      orderBy: [{ isSystem: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  async findOne(id: string) {
    const tpl = await this.prisma.emailTemplate.findUnique({ where: { id } });
    if (!tpl) throw new NotFoundException('Email template not found');
    return tpl;
  }

  async create(input: UpsertEmailTemplateInput, userId: string) {
    const existing = await this.prisma.emailTemplate.findUnique({
      where: { name: input.name },
    });
    if (existing) {
      throw new ConflictException(`Email template "${input.name}" already exists`);
    }

    const sanitizedHtml = this.sesService.sanitizeEmailHtml(input.htmlContent);
    const created = await this.prisma.emailTemplate.create({
      data: {
        name: input.name,
        category: input.category,
        subject: input.subject,
        previewText: input.previewText || null,
        builderJson: (input.builderJson as Prisma.InputJsonValue) ?? undefined,
        htmlContent: sanitizedHtml,
        textContent: input.textContent || null,
        isSystem: false,
      },
    });

    await this.auditService.log({
      userId,
      action: 'EMAIL_TEMPLATE_CREATED',
      resource: 'email',
      resourceId: created.id,
      summary: `Created email template "${created.name}"`,
    });

    return created;
  }

  async update(id: string, input: Partial<UpsertEmailTemplateInput>, userId: string) {
    const existing = await this.findOne(id);
    const updated = await this.prisma.emailTemplate.update({
      where: { id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.category ? { category: input.category } : {}),
        ...(input.subject ? { subject: input.subject } : {}),
        ...(input.previewText !== undefined ? { previewText: input.previewText || null } : {}),
        ...(input.builderJson !== undefined
          ? { builderJson: input.builderJson as Prisma.InputJsonValue }
          : {}),
        ...(input.htmlContent
          ? { htmlContent: this.sesService.sanitizeEmailHtml(input.htmlContent) }
          : {}),
        ...(input.textContent !== undefined ? { textContent: input.textContent || null } : {}),
      },
    });

    await this.auditService.log({
      userId,
      action: 'EMAIL_TEMPLATE_UPDATED',
      resource: 'email',
      resourceId: id,
      summary: `Updated email template "${existing.name}"`,
    });

    return updated;
  }

  async remove(id: string, userId: string) {
    const existing = await this.findOne(id);
    await this.prisma.emailTemplate.update({
      where: { id },
      data: { isActive: false },
    });
    await this.auditService.log({
      userId,
      action: 'EMAIL_TEMPLATE_DELETED',
      resource: 'email',
      resourceId: id,
      summary: `Archived email template "${existing.name}"`,
    });
    return { deleted: true, id };
  }

  async seedDefaults() {
    let seededCount = 0;
    for (const tpl of READY_MADE_EMAIL_TEMPLATES) {
      await this.prisma.emailTemplate.upsert({
        where: { name: tpl.name },
        update: {
          category: tpl.category,
          subject: tpl.subject,
          previewText: tpl.previewText,
          builderJson: tpl.builderJson as unknown as Prisma.InputJsonValue,
          htmlContent: tpl.htmlContent,
          textContent: tpl.textContent,
          isSystem: true,
          isActive: true,
        },
        create: {
          name: tpl.name,
          category: tpl.category,
          subject: tpl.subject,
          previewText: tpl.previewText,
          builderJson: tpl.builderJson as unknown as Prisma.InputJsonValue,
          htmlContent: tpl.htmlContent,
          textContent: tpl.textContent,
          isSystem: true,
          isActive: true,
        },
      });
      seededCount += 1;
    }
    return { seededCount };
  }

  async saveImageUpload(
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    userId: string,
  ) {
    const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
    if (!allowedMimes.has(file.mimetype)) {
      throw new BadRequestException('Only PNG, JPEG, GIF, or WebP images are allowed');
    }

    const uploadRoot = path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads', 'email');
    fs.mkdirSync(uploadRoot, { recursive: true });
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '') || '.png';
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    const fullPath = path.join(uploadRoot, fileName);
    fs.writeFileSync(fullPath, file.buffer);

    const apiBase = (process.env.API_URL || 'http://localhost:4000').replace(/\/$/, '');
    const publicUrl = `${apiBase}/api/v1/email/templates/media/${fileName}`;

    return this.prisma.mediaFile.create({
      data: {
        uploadedById: userId,
        originalName: file.originalname,
        storagePath: fullPath,
        publicUrl,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        channel: 'EMAIL',
      },
    });
  }
}
