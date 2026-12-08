import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PermissionAction, PermissionResource, buildPermissionKey } from '@radhix/shared-types';
import { RequirePermissions } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from './queue.service';

@ApiTags('Queue Monitoring')
@Controller('queue')
export class QueueController {
  constructor(
    private readonly queueService: QueueService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('health')
  @RequirePermissions(buildPermissionKey(PermissionResource.SETTINGS, PermissionAction.VIEW))
  async health(@Query('limit') limit = '25') {
    const [broker, recentExecutions, pendingOutbox] = await Promise.all([
      this.queueService.getHealth(),
      this.prisma.queueExecution.findMany({
        orderBy: { createdAt: 'desc' },
        take: Math.min(100, Math.max(1, Number(limit) || 25)),
      }),
      this.prisma.outboxEvent.count({ where: { status: 'PENDING' } }),
    ]);

    return {
      ...broker,
      pendingOutboxEvents: pendingOutbox,
      recentExecutions,
    };
  }
}
