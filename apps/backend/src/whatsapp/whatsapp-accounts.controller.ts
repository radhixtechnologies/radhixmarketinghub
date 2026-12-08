import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import {
  UpsertWhatsAppAccountInput,
  upsertWhatsAppAccountSchema,
} from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { WhatsAppAccountsService } from './whatsapp-accounts.service';

@ApiTags('WhatsApp Accounts')
@Controller('whatsapp/accounts')
export class WhatsAppAccountsController {
  constructor(private readonly accountsService: WhatsAppAccountsService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW))
  list() {
    return this.accountsService.list();
  }

  @Post()
  @RequirePermissions(
    buildPermissionKey(PermissionResource.INTEGRATIONS, PermissionAction.MANAGE_API),
  )
  upsert(
    @Body(new ZodValidationPipe(upsertWhatsAppAccountSchema)) body: UpsertWhatsAppAccountInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.accountsService.createOrUpdate(body, user.id);
  }

  @Post(':id/test')
  @RequirePermissions(
    buildPermissionKey(PermissionResource.INTEGRATIONS, PermissionAction.MANAGE_API),
  )
  test(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.accountsService.testConnection(id, user.id);
  }

  @Post(':id/disconnect')
  @RequirePermissions(
    buildPermissionKey(PermissionResource.INTEGRATIONS, PermissionAction.MANAGE_API),
  )
  disconnect(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.accountsService.disconnect(id, user.id);
  }
}
