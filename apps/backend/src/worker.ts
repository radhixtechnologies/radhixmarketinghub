import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { OutboxStatus } from '@prisma/client';
import { Worker } from 'bullmq';
import { QueueName } from '@radhix/shared-types';
import { AppModule } from './app.module';
import { AutomationService } from './automation/automation.service';
import { ScheduledCampaignsService } from './campaigns/scheduled-campaigns.service';
import { EmailCampaignsService } from './email/email-campaigns.service';
import { PrismaService } from './prisma/prisma.service';
import { QueueService } from './queue/queue.service';
import { WebhooksService } from './webhooks/webhooks.service';
import { WhatsAppCampaignsService } from './whatsapp/whatsapp-campaigns.service';

async function bootstrapWorker() {
  const logger = new Logger('WorkerBootstrap');
  const app = await NestFactory.createApplicationContext(AppModule);
  const configService = app.get(ConfigService);
  const queueService = app.get(QueueService);
  const prisma = app.get(PrismaService);
  const whatsAppCampaignsService = app.get(WhatsAppCampaignsService);
  const emailCampaignsService = app.get(EmailCampaignsService);
  const scheduledCampaignsService = app.get(ScheduledCampaignsService);
  const automationService = app.get(AutomationService);
  const webhooksService = app.get(WebhooksService);

  const connection = queueService.getConnectionOptions();
  const workers: Worker[] = [];

  const health = await queueService.getHealth();
  if (health.redisStatus !== 'CONNECTED') {
    logger.warn(
      'Redis is currently disconnected. Worker process will retry Redis connections in the background.',
    );
  }

  for (const queueName of Object.values(QueueName)) {
    const worker = new Worker(
      queueName,
      async (job) => {
        const startedAt = new Date();
        logger.log(`[${queueName}] Processing job ${job.id} (${job.name})`);

        if (queueName === QueueName.WHATSAPP_CAMPAIGNS) {
          const data = job.data as { recipientId?: string };
          if (data?.recipientId) {
            await whatsAppCampaignsService.processRecipientDispatch(data.recipientId);
          }
        } else if (queueName === QueueName.EMAIL_CAMPAIGNS) {
          const data = job.data as { recipientId?: string };
          if (data?.recipientId) {
            await emailCampaignsService.processRecipientDispatch(data.recipientId);
          }
        } else if (queueName === QueueName.SCHEDULED_CAMPAIGNS) {
          const data = job.data as { scheduledCampaignId?: string };
          if (data?.scheduledCampaignId) {
            await scheduledCampaignsService.executeScheduledRun(data.scheduledCampaignId);
          }
        } else if (queueName === QueueName.WEBHOOK_EVENTS) {
          const data = job.data as { webhookEventId?: string };
          if (data?.webhookEventId) {
            await webhooksService.processWebhookEventById(data.webhookEventId);
          }
        }

        const finishedAt = new Date();
        await prisma.queueExecution.create({
          data: {
            queueName,
            jobId: String(job.id ?? 'unknown'),
            jobName: job.name,
            status: 'COMPLETED',
            attemptsMade: job.attemptsMade,
            startedAt,
            finishedAt,
            durationMs: finishedAt.getTime() - startedAt.getTime(),
          },
        });
        return { ok: true };
      },
      {
        connection,
        concurrency: Number(configService.get<string>('WORKER_CONCURRENCY') || 5),
        ...(queueName === QueueName.WHATSAPP_CAMPAIGNS
          ? {
              limiter: {
                max: Number(configService.get<string>('DEFAULT_WHATSAPP_RATE_PER_SEC') || 20),
                duration: 1000,
              },
            }
          : queueName === QueueName.EMAIL_CAMPAIGNS
            ? {
                limiter: {
                  max: Number(configService.get<string>('DEFAULT_EMAIL_RATE_PER_SEC') || 14),
                  duration: 1000,
                },
              }
            : {}),
      },
    );

    worker.on('failed', async (job, err) => {
      logger.error(`[${queueName}] Job ${job?.id} failed: ${err.message}`);
      await prisma.queueExecution
        .create({
          data: {
            queueName,
            jobId: String(job?.id ?? 'unknown'),
            jobName: job?.name ?? 'unknown',
            status: 'FAILED',
            attemptsMade: job?.attemptsMade ?? 0,
            errorMessage: err.message,
            finishedAt: new Date(),
          },
        })
        .catch(() => undefined);
    });

    workers.push(worker);
  }

  // DB-backed Schedule Recovery Loop (ensures schedules survive Redis/app restarts)
  const scheduleTimer = setInterval(() => {
    void scheduledCampaignsService.processDueSchedules().catch((err) => {
      logger.error(`Schedule recovery error: ${err instanceof Error ? err.message : 'unknown'}`);
    });
    void automationService.processDueFollowUpTasks().catch((err) => {
      logger.error(`Follow-up automation error: ${err instanceof Error ? err.message : 'unknown'}`);
    });
  }, 30_000);

  // Transactional Outbox Sweeper (replays PENDING outbox events into BullMQ)
  const outboxTimer = setInterval(() => {
    void (async () => {
      const qHealth = await queueService.getHealth();
      if (qHealth.redisStatus !== 'CONNECTED') return;

      const pendingEvents = await prisma.outboxEvent.findMany({
        where: {
          status: OutboxStatus.PENDING,
          nextAttemptAt: { lte: new Date() },
        },
        take: 100,
        orderBy: { createdAt: 'asc' },
      });

      for (const evt of pendingEvents) {
        try {
          const payload = evt.payload as {
            campaignId?: string;
            recipientId?: string;
            idempotencyKey?: string;
          };
          if (evt.eventType === 'DISPATCH_WHATSAPP_RECIPIENT' && payload.recipientId) {
            await queueService.addJob(
              QueueName.WHATSAPP_CAMPAIGNS,
              'send-whatsapp-recipient',
              { campaignId: payload.campaignId, recipientId: payload.recipientId },
              { jobId: payload.idempotencyKey || evt.aggregateId },
            );
          } else if (evt.eventType === 'DISPATCH_EMAIL_RECIPIENT' && payload.recipientId) {
            await queueService.addJob(
              QueueName.EMAIL_CAMPAIGNS,
              'send-email-recipient',
              { campaignId: payload.campaignId, recipientId: payload.recipientId },
              { jobId: payload.idempotencyKey || evt.aggregateId },
            );
          }
          await prisma.outboxEvent.update({
            where: { id: evt.id },
            data: { status: OutboxStatus.DISPATCHED, dispatchedAt: new Date() },
          });
        } catch (err) {
          await prisma.outboxEvent.update({
            where: { id: evt.id },
            data: {
              attempts: { increment: 1 },
              lastError: err instanceof Error ? err.message : 'Outbox replay error',
              nextAttemptAt: new Date(Date.now() + 15_000),
            },
          });
        }
      }
    })().catch((err) => {
      logger.error(`Outbox sweeper error: ${err instanceof Error ? err.message : 'unknown'}`);
    });
  }, 15_000);

  logger.log(`Started ${workers.length} BullMQ queue workers, schedule poller, and outbox sweeper.`);

  const shutdown = async (signal: string) => {
    logger.log(`Received ${signal}, closing BullMQ workers gracefully...`);
    clearInterval(scheduleTimer);
    clearInterval(outboxTimer);
    await Promise.all(workers.map((w) => w.close()));
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrapWorker().catch((err) => {
  console.error('Worker bootstrap failed:', err);
  process.exit(1);
});
