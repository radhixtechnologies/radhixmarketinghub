import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import { ScheduleCampaignInput, scheduleCampaignSchema } from '@radhix/validation';
import { z } from 'zod';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ScheduledCampaignsService } from './scheduled-campaigns.service';

const rescheduleSchema = z.object({
  scheduledFor: z.string().min(1),
  timezone: z.string().default('Asia/Kolkata'),
});

@ApiTags('Scheduled Campaigns')
@Controller('scheduled-campaigns')
export class ScheduledCampaignsController {
  constructor(private readonly scheduledService: ScheduledCampaignsService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.VIEW))
  list() {
    return this.scheduledService.list();
  }

  @Post()
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.SEND))
  schedule(
    @Body(new ZodValidationPipe(scheduleCampaignSchema)) body: ScheduleCampaignInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.scheduledService.schedule(body, user);
  }

  @Patch(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.EDIT))
  reschedule(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rescheduleSchema))
    body: { scheduledFor: string; timezone: string },
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.scheduledService.reschedule(id, body.scheduledFor, body.timezone, user);
  }

  @Post(':id/cancel')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.EDIT))
  cancel(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.scheduledService.cancel(id, user);
  }
}
