import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import {
  ReplyWhatsAppConversationInput,
  replyWhatsAppConversationSchema,
} from '@radhix/validation';
import { z } from 'zod';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { WhatsAppInboxService } from './whatsapp-inbox.service';

const updateMetaSchema = z.object({
  assignedToId: z.string().uuid().nullable().optional(),
  internalNotes: z.string().max(4000).optional(),
});

@ApiTags('WhatsApp Inbox')
@Controller('whatsapp/conversations')
export class WhatsAppInboxController {
  constructor(private readonly inboxService: WhatsAppInboxService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW))
  list(
    @Query('search') search?: string,
    @Query('assignedToId') assignedToId?: string,
  ) {
    return this.inboxService.listConversations({ search, assignedToId });
  }

  @Get(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW))
  getDetail(@Param('id') id: string) {
    return this.inboxService.getConversationDetail(id);
  }

  @Patch(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.EDIT))
  updateMeta(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateMetaSchema))
    body: { assignedToId?: string | null; internalNotes?: string },
  ) {
    return this.inboxService.updateConversationMeta(id, body);
  }

  @Post(':id/reply')
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.CREATE))
  reply(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(replyWhatsAppConversationSchema))
    body: ReplyWhatsAppConversationInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.inboxService.reply(id, body, user);
  }
}
