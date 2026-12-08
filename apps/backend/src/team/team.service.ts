import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LeadStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthenticatedUserProfile } from '@radhix/shared-types';
import { CreateEmployeeInput, UpdateEmployeeInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listEmployees() {
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        jobTitle: true,
        isActive: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        role: { select: { id: true, code: true, name: true } },
        _count: {
          select: {
            createdCampaigns: true,
            approvedCampaigns: true,
            assignedContacts: true,
            assignedTasks: true,
            importJobs: true,
          },
        },
      },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
    });

    const convertedGrouped = await this.prisma.contact.groupBy({
      by: ['assignedToId'],
      where: { deletedAt: null, leadStatus: LeadStatus.CONVERTED, assignedToId: { not: null } },
      _count: { id: true },
    });
    const convertedMap = new Map(
      convertedGrouped.map((g) => [g.assignedToId!, g._count.id]),
    );

    return users.map((u) => ({
      ...u,
      metrics: {
        campaignsCreated: u._count.createdCampaigns,
        campaignsApproved: u._count.approvedCampaigns,
        contactsImportedJobs: u._count.importJobs,
        followUpTasks: u._count.assignedTasks,
        leadsAssigned: u._count.assignedContacts,
        leadsConverted: convertedMap.get(u.id) || 0,
      },
    }));
  }

  async createEmployee(
    input: CreateEmployeeInput,
    actor: AuthenticatedUserProfile,
  ) {
    const existing = await this.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
    });
    if (existing) {
      throw new ConflictException(`Employee with email ${input.email} already exists`);
    }

    const role = await this.prisma.role.findUnique({ where: { id: input.roleId } });
    if (!role) throw new BadRequestException('Invalid role selected');

    const passwordHash = await bcrypt.hash(input.password, 12);
    const created = await this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone || null,
        jobTitle: input.jobTitle || null,
        roleId: input.roleId,
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        jobTitle: true,
        isActive: true,
        role: { select: { id: true, code: true, name: true } },
      },
    });

    await this.auditService.log({
      userId: actor.id,
      action: 'EMPLOYEE_CREATED',
      resource: 'team',
      resourceId: created.id,
      summary: `Created employee ${created.firstName} ${created.lastName} (${created.email}) as ${role.name}`,
    });

    return created;
  }

  async updateEmployee(
    id: string,
    input: UpdateEmployeeInput,
    actor: AuthenticatedUserProfile,
  ) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Employee not found');

    if (input.roleId) {
      const role = await this.prisma.role.findUnique({ where: { id: input.roleId } });
      if (!role) throw new BadRequestException('Invalid role ID');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(input.firstName ? { firstName: input.firstName } : {}),
        ...(input.lastName ? { lastName: input.lastName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
        ...(input.jobTitle !== undefined ? { jobTitle: input.jobTitle || null } : {}),
        ...(input.roleId ? { roleId: input.roleId } : {}),
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        jobTitle: true,
        isActive: true,
        role: { select: { id: true, code: true, name: true } },
      },
    });

    await this.auditService.log({
      userId: actor.id,
      action: 'EMPLOYEE_UPDATED',
      resource: 'team',
      resourceId: id,
      summary: `Updated employee ${updated.firstName} ${updated.lastName}`,
    });

    return updated;
  }

  async setActiveStatus(
    id: string,
    isActive: boolean,
    actor: AuthenticatedUserProfile,
  ) {
    if (id === actor.id && !isActive) {
      throw new BadRequestException('You cannot deactivate your own Super Admin account');
    }

    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Employee not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { isActive } });
      if (!isActive) {
        await tx.userSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });

    await this.auditService.log({
      userId: actor.id,
      action: isActive ? 'EMPLOYEE_ACTIVATED' : 'EMPLOYEE_DEACTIVATED',
      resource: 'team',
      resourceId: id,
      summary: `${isActive ? 'Activated' : 'Deactivated'} employee ${existing.email}`,
    });

    return { id, isActive };
  }
}
