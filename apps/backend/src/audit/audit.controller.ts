import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PermissionAction, PermissionResource, buildPermissionKey } from '@radhix/shared-types';
import { RequirePermissions } from '../common/decorators';
import { AuditService } from './audit.service';

@ApiTags('Audit')
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.AUDIT, PermissionAction.VIEW))
  async list(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('resource') resource?: string,
    @Query('userId') userId?: string,
    @Query('search') search?: string,
  ) {
    return this.auditService.list({
      page: Math.max(1, Number(page) || 1),
      limit: Math.min(100, Math.max(1, Number(limit) || 20)),
      resource,
      userId,
      search,
    });
  }
}
