import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ChannelType, SuppressionReason } from '@prisma/client';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import { AddSuppressionInput, addSuppressionSchema } from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { SuppressionService } from './suppression.service';

@ApiTags('Suppression')
@Controller('contacts/suppression')
export class SuppressionController {
  constructor(private readonly suppressionService: SuppressionService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.SUPPRESSION, PermissionAction.VIEW))
  list(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('channel') channel?: ChannelType,
    @Query('reason') reason?: SuppressionReason,
    @Query('search') search?: string,
  ) {
    return this.suppressionService.list({
      page: Math.max(1, Number(page) || 1),
      limit: Math.min(100, Math.max(1, Number(limit) || 20)),
      channel,
      reason,
      search,
    });
  }

  @Post()
  @RequirePermissions(buildPermissionKey(PermissionResource.SUPPRESSION, PermissionAction.CREATE))
  addManual(
    @Body(new ZodValidationPipe(addSuppressionSchema)) body: AddSuppressionInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.suppressionService.addManual(body, user.id);
  }
}
