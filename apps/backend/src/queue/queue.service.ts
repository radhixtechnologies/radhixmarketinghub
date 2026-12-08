import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, JobsOptions } from 'bullmq';
import Redis from 'ioredis';
import { QueueName } from '@radhix/shared-types';

export interface QueueHealthItem {
  name: QueueName;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private redisClient: Redis | null = null;
  private readonly queues = new Map<QueueName, Queue>();
  private redisConnected = false;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    if (this.configService.get<string>('NODE_ENV') === 'test') {
      return;
    }

    const host = this.configService.get<string>('REDIS_HOST') || '127.0.0.1';
    const port = Number(this.configService.get<string>('REDIS_PORT') || 6379);
    const password = this.configService.get<string>('REDIS_PASSWORD') || undefined;
    const db = Number(this.configService.get<string>('REDIS_DB') || 0);

    this.redisClient = new Redis({
      host,
      port,
      password,
      db,
      lazyConnect: true,
      maxRetriesPerRequest: null,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 2000, 30000),
    });

    this.redisClient.on('ready', () => {
      this.redisConnected = true;
      this.logger.log(`Redis connected (${host}:${port})`);
    });

    this.redisClient.on('error', (err) => {
      if (this.redisConnected) {
        this.logger.warn(`Redis error: ${err.message}`);
      }
      this.redisConnected = false;
    });

    this.redisClient.on('close', () => {
      this.redisConnected = false;
    });

    try {
      await this.redisClient.connect();
      this.initQueues();
    } catch (err) {
      this.redisConnected = false;
      this.logger.warn(
        `Redis not reachable at ${host}:${port} (${err instanceof Error ? err.message : 'connection failed'}). Queue health will report DISCONNECTED until Redis is running.`,
      );
    }
  }

  private initQueues(): void {
    if (!this.redisClient) return;
    for (const queueName of Object.values(QueueName)) {
      if (!this.queues.has(queueName)) {
        const queue = new Queue(queueName, {
          connection: this.getConnectionOptions(),
          defaultJobOptions: {
            attempts: 5,
            backoff: {
              type: 'exponential',
              delay: 5000,
            },
            removeOnComplete: { count: 1000 },
            removeOnFail: false,
          },
        });
        this.queues.set(queueName, queue);
      }
    }
  }

  getConnectionOptions() {
    return {
      host: this.configService.get<string>('REDIS_HOST') || '127.0.0.1',
      port: Number(this.configService.get<string>('REDIS_PORT') || 6379),
      password: this.configService.get<string>('REDIS_PASSWORD') || undefined,
      db: Number(this.configService.get<string>('REDIS_DB') || 0),
      maxRetriesPerRequest: null as null,
    };
  }

  async addJob<T extends object>(
    queueName: QueueName,
    jobName: string,
    data: T,
    options?: JobsOptions,
  ): Promise<{ id: string | undefined; queued: boolean }> {
    if (!this.redisConnected) {
      throw new Error(`Redis is disconnected; cannot enqueue job ${jobName} to ${queueName}`);
    }
    this.initQueues();
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new Error(`Queue ${queueName} is not initialized`);
    }
    const job = await queue.add(jobName, data, options);
    return { id: job.id, queued: true };
  }

  async getHealth(): Promise<{
    redisStatus: 'CONNECTED' | 'DISCONNECTED';
    queues: QueueHealthItem[];
  }> {
    if (!this.redisClient || !this.redisConnected) {
      return {
        redisStatus: 'DISCONNECTED',
        queues: Object.values(QueueName).map((name) => ({
          name,
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          delayed: 0,
        })),
      };
    }

    try {
      await this.redisClient.ping();
      this.initQueues();
      const queues = await Promise.all(
        Object.values(QueueName).map(async (name) => {
          const queue = this.queues.get(name);
          if (!queue) {
            return { name, waiting: 0, active: 0, completed: 0, failed: 0, delayed: 0 };
          }
          const counts = await queue.getJobCounts(
            'waiting',
            'active',
            'completed',
            'failed',
            'delayed',
          );
          return {
            name,
            waiting: counts.waiting ?? 0,
            active: counts.active ?? 0,
            completed: counts.completed ?? 0,
            failed: counts.failed ?? 0,
            delayed: counts.delayed ?? 0,
          };
        }),
      );
      return { redisStatus: 'CONNECTED', queues };
    } catch {
      this.redisConnected = false;
      return {
        redisStatus: 'DISCONNECTED',
        queues: Object.values(QueueName).map((name) => ({
          name,
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          delayed: 0,
        })),
      };
    }
  }

  async onModuleDestroy(): Promise<void> {
    for (const queue of this.queues.values()) {
      await queue.close().catch(() => undefined);
    }
    if (this.redisClient) {
      await this.redisClient.quit().catch(() => undefined);
    }
  }
}
