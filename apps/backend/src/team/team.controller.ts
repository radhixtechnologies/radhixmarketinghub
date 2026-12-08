import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import {
  CreateEmployeeInput,
  UpdateEmployeeInput,
  createEmployeeSchema,
  updateEmployeeSchema,
} from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { TeamService } from './team.service';

@ApiTags('Team Management')
@Controller('team')
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.TEAM, PermissionAction.VIEW))
  listEmployees() {
    return this.teamService.listEmployees();
  }

  @Post()
  @RequirePermissions(
    buildPermissionKey(PermissionResource.TEAM, PermissionAction.MANAGE_USERS),
  )
  createEmployee(
    @Body(new ZodValidationPipe(createEmployeeSchema)) body: CreateEmployeeInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.teamService.createEmployee(body, user);
  }

  @Patch(':id')
  @RequirePermissions(
    buildPermissionKey(PermissionResource.TEAM, PermissionAction.MANAGE_USERS),
  )
  updateEmployee(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateEmployeeSchema)) body: UpdateEmployeeInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.teamService.updateEmployee(id, body, user);
  }

  @Post(':id/activate')
  @RequirePermissions(
    buildPermissionKey(PermissionResource.TEAM, PermissionAction.MANAGE_USERS),
  )
  activate(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.teamService.setActiveStatus(id, true, user);
  }

  @Post(':id/deactivate')
  @RequirePermissions(
    buildPermissionKey(PermissionResource.TEAM, PermissionAction.MANAGE_USERS),
  )
  deactivate(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.teamService.setActiveStatus(id, false, user);
  }
}
