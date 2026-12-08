import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import { UpsertEmailAccountInput, upsertEmailAccountSchema } from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { EmailAccountsService } from './email-accounts.service';

@ApiTags('Email Accounts')
@Controller('email/accounts')
export class EmailAccountsController {
  constructor(private readonly accountsService: EmailAccountsService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW))
  list() {
    return this.accountsService.list();
  }

  @Post()
  @RequirePermissions(
    buildPermissionKey(PermissionResource.INTEGRATIONS, PermissionAction.MANAGE_API),
  )
  upsert(
    @Body(new ZodValidationPipe(upsertEmailAccountSchema)) body: UpsertEmailAccountInput,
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

  @Post(':id/enable-suppression')
  @RequirePermissions(
    buildPermissionKey(PermissionResource.INTEGRATIONS, PermissionAction.MANAGE_API),
  )
  enableSuppression(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.accountsService.enableAccountSuppression(id, user.id);
  }

  @Post(':id/disconnect')
  @RequirePermissions(
    buildPermissionKey(PermissionResource.INTEGRATIONS, PermissionAction.MANAGE_API),
  )
  disconnect(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.accountsService.disconnect(id, user.id);
  }
}
