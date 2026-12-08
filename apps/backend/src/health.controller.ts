import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from './common/decorators';
import { PrismaService } from './prisma/prisma.service';
import { QueueService } from './queue/queue.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
  ) {}

  @Public()
  @Get()
  async check() {
    const [database, queueHealth] = await Promise.all([
      this.prisma.healthCheck(),
      this.queueService.getHealth(),
    ]);

    return {
      status: database === 'UP' ? 'OK' : 'DEGRADED',
      service: 'radhix-marketing-hub-api',
      database,
      redis: queueHealth.redisStatus,
      timestamp: new Date().toISOString(),
    };
  }
}
