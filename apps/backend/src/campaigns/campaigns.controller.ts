import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CampaignStatus, ChannelType, RecipientStatus } from '@prisma/client';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import { RecordCampaignCostInput, recordCampaignCostSchema } from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CampaignsService } from './campaigns.service';

@ApiTags('Campaigns')
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaignsService: CampaignsService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.VIEW))
  list(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('channel') channel?: ChannelType,
    @Query('status') status?: CampaignStatus,
    @Query('search') search?: string,
  ) {
    return this.campaignsService.list({
      page: Math.max(1, Number(page) || 1),
      limit: Math.min(100, Math.max(1, Number(limit) || 20)),
      channel,
      status,
      search,
    });
  }

  @Get(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.VIEW))
  findOne(@Param('id') id: string) {
    return this.campaignsService.findOne(id);
  }

  @Post(':id/pause')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.EDIT))
  pause(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.campaignsService.pause(id, user);
  }

  @Post(':id/resume')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.SEND))
  resume(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.campaignsService.resume(id, user);
  }

  @Post(':id/cancel')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.EDIT))
  cancel(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.campaignsService.cancel(id, user);
  }

  @Post(':id/costs')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.EDIT))
  recordCost(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(recordCampaignCostSchema)) body: RecordCampaignCostInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.campaignsService.recordCost(id, body, user);
  }

  @Get(':id/recipients')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.VIEW))
  recipients(
    @Param('id') id: string,
    @Query('page') page = '1',
    @Query('limit') limit = '30',
    @Query('status') status?: RecipientStatus,
  ) {
    return this.campaignsService.getRecipients(
      id,
      Math.max(1, Number(page) || 1),
      Math.min(100, Math.max(1, Number(limit) || 30)),
      status,
    );
  }
}
