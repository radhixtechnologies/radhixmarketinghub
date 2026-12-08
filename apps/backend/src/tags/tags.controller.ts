import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import { CreateTagInput, createTagSchema } from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { TagsService } from './tags.service';

@ApiTags('Tags')
@Controller('tags')
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.TAGS, PermissionAction.VIEW))
  list() {
    return this.tagsService.list();
  }

  @Post()
  @RequirePermissions(buildPermissionKey(PermissionResource.TAGS, PermissionAction.CREATE))
  create(
    @Body(new ZodValidationPipe(createTagSchema)) body: CreateTagInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.tagsService.create(body, user.id);
  }

  @Patch(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.TAGS, PermissionAction.EDIT))
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createTagSchema.partial())) body: Partial<CreateTagInput>,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.tagsService.update(id, body, user.id);
  }

  @Delete(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.TAGS, PermissionAction.DELETE))
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.tagsService.remove(id, user.id);
  }
}
