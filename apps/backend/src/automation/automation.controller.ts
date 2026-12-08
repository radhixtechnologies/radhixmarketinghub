import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { TaskStatus } from '@prisma/client';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import { CreateAutomationRuleInput, createAutomationRuleSchema } from '@radhix/validation';
import { z } from 'zod';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AutomationService } from './automation.service';

const toggleSchema = z.object({ isEnabled: z.boolean() });

@ApiTags('Automation')
@Controller('automation')
export class AutomationController {
  constructor(private readonly automationService: AutomationService) {}

  @Get('rules')
  @RequirePermissions(buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.VIEW))
  listRules() {
    return this.automationService.listRules();
  }

  @Post('rules')
  @RequirePermissions(buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.CREATE))
  createRule(
    @Body(new ZodValidationPipe(createAutomationRuleSchema)) body: CreateAutomationRuleInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.automationService.createRule(body, user);
  }

  @Patch('rules/:id')
  @RequirePermissions(buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.EDIT))
  updateRule(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createAutomationRuleSchema.partial()))
    body: Partial<CreateAutomationRuleInput>,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.automationService.updateRule(id, body, user);
  }

  @Post('rules/:id/toggle')
  @RequirePermissions(buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.EDIT))
  toggleRule(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(toggleSchema)) body: { isEnabled: boolean },
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.automationService.toggleRule(id, body.isEnabled, user);
  }

  @Delete('rules/:id')
  @RequirePermissions(buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.DELETE))
  deleteRule(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.automationService.deleteRule(id, user);
  }

  @Get('logs')
  @RequirePermissions(buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.VIEW))
  listLogs(@Query('page') page = '1', @Query('limit') limit = '30') {
    return this.automationService.listLogs(
      Math.max(1, Number(page) || 1),
      Math.min(100, Math.max(1, Number(limit) || 30)),
    );
  }

  @Get('follow-ups')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.VIEW))
  listFollowUps(
    @CurrentUser() user: AuthenticatedUserProfile,
    @Query('status') status?: TaskStatus,
  ) {
    return this.automationService.listFollowUps(user, status);
  }
}
