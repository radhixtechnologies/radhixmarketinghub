import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import {
  ImportConfirmInput,
  ImportPreviewInput,
  importConfirmSchema,
  importPreviewSchema,
} from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ImportsService } from './imports.service';

@ApiTags('Imports')
@Controller('imports')
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.IMPORT))
  listJobs() {
    return this.importsService.listJobs();
  }

  @Get(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.IMPORT))
  getJob(@Param('id') id: string) {
    return this.importsService.getJob(id);
  }

  @Post('upload')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.IMPORT))
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  uploadFile(
    @UploadedFile()
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }
    return this.importsService.uploadFile(file, user);
  }

  @Post(':id/preview')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.IMPORT))
  preview(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(importPreviewSchema)) body: ImportPreviewInput,
  ) {
    return this.importsService.previewValidation(id, body.columnMapping);
  }

  @Post(':id/confirm')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.IMPORT))
  confirm(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(importConfirmSchema)) body: ImportConfirmInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.importsService.confirmImport(id, body, user);
  }
}
