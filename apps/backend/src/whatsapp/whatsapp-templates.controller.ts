import { Body, Controller, Get, Post, Query } from '@nestjs/common';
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
import { WhatsAppTemplatesService } from './whatsapp-templates.service';

const syncSchema = z.object({ accountId: z.string().uuid() });

@ApiTags('WhatsApp Templates')
@Controller('whatsapp/templates')
export class WhatsAppTemplatesController {
  constructor(private readonly templatesService: WhatsAppTemplatesService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW))
  list(
    @Query('accountId') accountId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.templatesService.list({ accountId, status, search });
  }

  @Post('sync')
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.CREATE))
  sync(
    @Body(new ZodValidationPipe(syncSchema)) body: { accountId: string },
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.templatesService.syncFromMeta(body.accountId, user.id);
  }
}
