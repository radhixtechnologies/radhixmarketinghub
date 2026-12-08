import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApprovalDecision } from '@prisma/client';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import {
  RequestApprovalInput,
  ReviewApprovalInput,
  requestApprovalSchema,
  reviewApprovalSchema,
} from '@radhix/validation';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ApprovalsService } from './approvals.service';

@ApiTags('Approvals')
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.APPROVALS, PermissionAction.VIEW))
  list(@Query('decision') decision?: ApprovalDecision) {
    return this.approvalsService.list(decision);
  }

  @Post('request/:campaignId')
  @RequirePermissions(buildPermissionKey(PermissionResource.APPROVALS, PermissionAction.CREATE))
  requestApproval(
    @Param('campaignId') campaignId: string,
    @Body(new ZodValidationPipe(requestApprovalSchema)) body: RequestApprovalInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.approvalsService.requestApproval(campaignId, body.requestNotes, user);
  }

  @Post(':id/approve')
  @RequirePermissions(buildPermissionKey(PermissionResource.APPROVALS, PermissionAction.APPROVE))
  approve(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewApprovalSchema)) body: ReviewApprovalInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.approvalsService.approve(id, body.reviewNotes, user);
  }

  @Post(':id/reject')
  @RequirePermissions(buildPermissionKey(PermissionResource.APPROVALS, PermissionAction.APPROVE))
  reject(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewApprovalSchema)) body: ReviewApprovalInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.approvalsService.reject(id, body.reviewNotes, user);
  }
}
