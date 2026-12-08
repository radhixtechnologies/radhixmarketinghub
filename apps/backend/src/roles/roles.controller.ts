import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import { z } from 'zod';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RolesService } from './roles.service';

const updateRolePermsSchema = z.object({
  permissionKeys: z.array(z.string().min(3)),
});

@ApiTags('Roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.TEAM, PermissionAction.VIEW))
  listRoles() {
    return this.rolesService.listRoles();
  }

  @Put(':id/permissions')
  @RequirePermissions(buildPermissionKey(PermissionResource.TEAM, PermissionAction.MANAGE_USERS))
  updatePermissions(
    @Param('id') roleId: string,
    @Body(new ZodValidationPipe(updateRolePermsSchema)) body: { permissionKeys: string[] },
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.rolesService.updateRolePermissions(roleId, body.permissionKeys, user.id);
  }
}
