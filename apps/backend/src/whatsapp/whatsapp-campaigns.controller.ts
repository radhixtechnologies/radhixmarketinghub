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
  CreateWhatsAppCampaignInput,
  SegmentFiltersInput,
  createWhatsAppCampaignSchema,
  segmentFiltersSchema,
} from '@radhix/validation';
import { z } from 'zod';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { WhatsAppCampaignsService } from './whatsapp-campaigns.service';

const estimateSchema = z.object({
  segmentId: z.string().uuid().optional().nullable(),
  tagIds: z.array(z.string().uuid()).optional(),
  filters: segmentFiltersSchema.optional(),
});

const testSendSchema = z.object({
  toPhone: z.string().trim().min(7),
});

const sendSchema = z.object({
  confirmProductionSend: z.boolean().optional().default(false),
});

@ApiTags('WhatsApp Campaigns')
@Controller('whatsapp')
export class WhatsAppCampaignsController {
  constructor(private readonly campaignsService: WhatsAppCampaignsService) {}

  @Get('campaigns')
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW))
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
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW))
  estimate(
    @Body(new ZodValidationPipe(estimateSchema))
    body: { segmentId?: string | null; tagIds?: string[]; filters?: SegmentFiltersInput },
  ) {
    return this.campaignsService.estimateAudience(body);
  }

  @Post('campaigns')
  @RequirePermissions(buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.CREATE))
  create(
    @Body(new ZodValidationPipe(createWhatsAppCampaignSchema)) body: CreateWhatsAppCampaignInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.campaignsService.create(body, user);
  }

  @Post('campaigns/:id/test-send')
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.CREATE))
  testSend(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(testSendSchema)) body: { toPhone: string },
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.campaignsService.sendTestMessage(id, body.toPhone, user);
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

  @Get('campaigns/:id/recipients')
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW))
  getRecipients(
    @Param('id') id: string,
    @Query('page') page = '1',
    @Query('limit') limit = '30',
  ) {
    return this.campaignsService.getRecipients(
      id,
      Math.max(1, Number(page) || 1),
      Math.min(100, Math.max(1, Number(limit) || 30)),
    );
  }

  @Get('messages')
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW))
  listLogs(
    @Query('page') page = '1',
    @Query('limit') limit = '30',
    @Query('status') status?: RecipientStatus,
  ) {
    return this.campaignsService.listMessageLogs(
      Math.max(1, Number(page) || 1),
      Math.min(100, Math.max(1, Number(limit) || 30)),
      status,
    );
  }
}
