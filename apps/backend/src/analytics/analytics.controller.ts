import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { PermissionAction, PermissionResource, buildPermissionKey } from '@radhix/shared-types';
import { RequirePermissions } from '../common/decorators';
import { ReportsService } from '../reports/reports.service';
import { AnalyticsService, DateRangePreset } from './analytics.service';

@ApiTags('Analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly reportsService: ReportsService,
  ) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.ANALYTICS, PermissionAction.VIEW))
  getAnalytics(
    @Query('preset') preset: DateRangePreset = 'last30days',
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.analyticsService.getFullAnalytics({ preset, from, to });
  }

  @Get('export')
  @RequirePermissions(buildPermissionKey(PermissionResource.ANALYTICS, PermissionAction.EXPORT))
  async exportReport(
    @Res() res: Response,
    @Query('format') format: 'csv' | 'xlsx' | 'pdf' = 'csv',
    @Query('section') section: 'campaigns' | 'expenses' | 'team' | 'summary' = 'campaigns',
    @Query('preset') preset: DateRangePreset = 'last30days',
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const dataset = await this.analyticsService.buildExportDataset(section, {
      preset,
      from,
      to,
    });
    const safeFormat = format === 'xlsx' || format === 'pdf' ? format : 'csv';
    const file = await this.reportsService.generateExport(safeFormat, dataset);

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.send(file.buffer);
  }
}
