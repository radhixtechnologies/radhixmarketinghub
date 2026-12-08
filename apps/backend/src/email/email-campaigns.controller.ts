import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CampaignStatus, RecipientStatus } from '@prisma/client';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import {
  CreateEmailCampaignInput,
  SegmentFiltersInput,
  createEmailCampaignSchema,
  segmentFiltersSchema,
} from '@radhix/validation';
import { z } from 'zod';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { EmailCampaignsService } from './email-campaigns.service';

const estimateSchema = z.object({
  segmentId: z.string().uuid().optional().nullable(),
  tagIds: z.array(z.string().uuid()).optional(),
  filters: segmentFiltersSchema.optional(),
});

const testEmailSchema = z.object({ toEmail: z.string().trim().email() });
const sendSchema = z.object({
  confirmProductionSend: z.boolean().optional().default(false),
});

@ApiTags('Email Campaigns')
@Controller('email')
export class EmailCampaignsController {
  constructor(private readonly campaignsService: EmailCampaignsService) {}

  @Get('campaigns')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW))
  list(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('status') status?: CampaignStatus,
  ) {
    return this.campaignsService.list(
      Math.max(1, Number(page) || 1),
      Math.min(100, Math.max(1, Number(limit) || 20)),
      status,
    );
  }

  @Post('campaigns/estimate')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW))
  estimate(
    @Body(new ZodValidationPipe(estimateSchema))
    body: { segmentId?: string | null; tagIds?: string[]; filters?: SegmentFiltersInput },
  ) {
    return this.campaignsService.estimateAudience(body);
  }

  @Post('campaigns')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.CREATE))
  create(
    @Body(new ZodValidationPipe(createEmailCampaignSchema)) body: CreateEmailCampaignInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.campaignsService.create(body, user);
  }

  @Get('campaigns/:id/preview')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW))
  preview(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.campaignsService.previewCampaign(id, user);
  }

  @Post('campaigns/:id/test-send')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.CREATE))
  testSend(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(testEmailSchema)) body: { toEmail: string },
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.campaignsService.sendTestEmail(id, body.toEmail, user);
  }

  @Post('campaigns/:id/send')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.SEND))
  send(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sendSchema)) body: { confirmProductionSend?: boolean },
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.campaignsService.startDispatch(id, body, user);
  }

  @Get('logs')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW))
  listLogs(
    @Query('page') page = '1',
    @Query('limit') limit = '30',
    @Query('status') status?: RecipientStatus,
  ) {
    return this.campaignsService.listEmailLogs(
      Math.max(1, Number(page) || 1),
      Math.min(100, Math.max(1, Number(limit) || 30)),
      status,
    );
  }
}
