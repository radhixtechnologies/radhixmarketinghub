import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import { UpsertEmailTemplateInput, upsertEmailTemplateSchema } from '@radhix/validation';
import { CurrentUser, Public, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { EmailTemplatesService } from './email-templates.service';

@ApiTags('Email Templates')
@Controller('email/templates')
export class EmailTemplatesController {
  constructor(private readonly templatesService: EmailTemplatesService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW))
  list(@Query('search') search?: string, @Query('category') category?: string) {
    return this.templatesService.list(search, category);
  }

  @Post('seed-defaults')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.CREATE))
  seedDefaults() {
    return this.templatesService.seedDefaults();
  }

  @Post('media')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.CREATE))
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadMedia(
    @UploadedFile()
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    if (!file) throw new BadRequestException('Image file is required');
    return this.templatesService.saveImageUpload(file, user.id);
  }

  @Public()
  @Get('media/:fileName')
  serveMedia(@Param('fileName') fileName: string, @Res() res: Response) {
    const safeName = path.basename(fileName);
    const fullPath = path.resolve(
      process.cwd(),
      process.env.UPLOAD_DIR || './uploads',
      'email',
      safeName,
    );
    if (!fs.existsSync(fullPath)) {
      res.status(404).send('Not found');
      return;
    }
    res.sendFile(fullPath);
  }

  @Get(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW))
  findOne(@Param('id') id: string) {
    return this.templatesService.findOne(id);
  }

  @Post()
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.CREATE))
  create(
    @Body(new ZodValidationPipe(upsertEmailTemplateSchema)) body: UpsertEmailTemplateInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.templatesService.create(body, user.id);
  }

  @Patch(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.EDIT))
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(upsertEmailTemplateSchema.partial()))
    body: Partial<UpsertEmailTemplateInput>,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.templatesService.update(id, body, user.id);
  }

  @Delete(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.EMAIL, PermissionAction.DELETE))
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.templatesService.remove(id, user.id);
  }
}
