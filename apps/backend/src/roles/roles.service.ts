import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      include: {
        _count: { select: { users: true } },
        permissions: {
          include: { permission: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return roles.map((role) => ({
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      userCount: role._count.users,
      permissionKeys: role.permissions.map((rp) => rp.permission.key),
    }));
  }

  async updateRolePermissions(
    roleId: string,
    permissionKeys: string[],
    actorUserId: string,
  ) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('Role not found');

    const permissions = await this.prisma.permission.findMany({
      where: { key: { in: permissionKeys } },
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (permissions.length > 0) {
        await tx.rolePermission.createMany({
          data: permissions.map((perm) => ({
            roleId,
            permissionId: perm.id,
          })),
        });
      }
    });

    await this.auditService.log({
      userId: actorUserId,
      action: 'ROLE_PERMISSIONS_UPDATED',
      resource: 'roles',
      resourceId: roleId,
      summary: `Updated permissions for role ${role.name} (${permissions.length} granted)`,
      metadata: { permissionCount: permissions.length },
    });

    return {
      roleId,
      permissionKeys: permissions.map((p) => p.key),
    };
  }
}
