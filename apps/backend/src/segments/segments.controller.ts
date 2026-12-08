import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import {
  CreateSegmentInput,
  SegmentFiltersInput,
  createSegmentSchema,
  segmentFiltersSchema,
} from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { SegmentsService } from './segments.service';

@ApiTags('Segments')
@Controller('segments')
export class SegmentsController {
  constructor(private readonly segmentsService: SegmentsService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.VIEW))
  list() {
    return this.segmentsService.list();
  }

  @Post('preview')
  @RequirePermissions(buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.VIEW))
  preview(
    @Body(new ZodValidationPipe(segmentFiltersSchema)) body: SegmentFiltersInput,
  ) {
    return this.segmentsService.previewCount(body);
  }

  @Post()
  @RequirePermissions(buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.CREATE))
  create(
    @Body(new ZodValidationPipe(createSegmentSchema)) body: CreateSegmentInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.segmentsService.create(body, user.id);
  }

  @Patch(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.EDIT))
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createSegmentSchema.partial())) body: Partial<CreateSegmentInput>,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.segmentsService.update(id, body, user.id);
  }

  @Delete(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.DELETE))
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.segmentsService.remove(id, user.id);
  }
}
