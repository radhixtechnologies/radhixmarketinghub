import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import {
  UpdateBackupSettingsInput,
  UpdateGeneralSettingsInput,
  UpdateSecuritySettingsInput,
  UpdateSendingLimitsInput,
  updateBackupSettingsSchema,
  updateGeneralSettingsSchema,
  updateSecuritySettingsSchema,
  updateSendingLimitsSchema,
} from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { SettingsService } from './settings.service';

@ApiTags('Settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.SETTINGS, PermissionAction.VIEW))
  getSettings() {
    return this.settingsService.getSettings();
  }

  @Put('general')
  @RequirePermissions(buildPermissionKey(PermissionResource.SETTINGS, PermissionAction.EDIT))
  updateGeneral(
    @Body(new ZodValidationPipe(updateGeneralSettingsSchema)) body: UpdateGeneralSettingsInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.settingsService.updateGeneral(body, user.id);
  }

  @Put('limits')
  @RequirePermissions(buildPermissionKey(PermissionResource.SETTINGS, PermissionAction.EDIT))
  updateSendingLimits(
    @Body(new ZodValidationPipe(updateSendingLimitsSchema)) body: UpdateSendingLimitsInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.settingsService.updateSendingLimits(body, user.id);
  }

  @Put('security')
  @RequirePermissions(buildPermissionKey(PermissionResource.SETTINGS, PermissionAction.EDIT))
  updateSecurity(
    @Body(new ZodValidationPipe(updateSecuritySettingsSchema)) body: UpdateSecuritySettingsInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.settingsService.updateSecurity(body, user.id);
  }

  @Put('backup')
  @RequirePermissions(buildPermissionKey(PermissionResource.SETTINGS, PermissionAction.EDIT))
  updateBackup(
    @Body(new ZodValidationPipe(updateBackupSettingsSchema)) body: UpdateBackupSettingsInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.settingsService.updateBackup(body, user.id);
  }
}
