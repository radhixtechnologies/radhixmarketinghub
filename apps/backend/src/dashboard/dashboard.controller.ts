import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PermissionAction, PermissionResource, buildPermissionKey } from '@radhix/shared-types';
import { RequirePermissions } from '../common/decorators';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('summary')
  @RequirePermissions(buildPermissionKey(PermissionResource.DASHBOARD, PermissionAction.VIEW))
  getSummary() {
    return this.dashboardService.getSummary();
  }
}
