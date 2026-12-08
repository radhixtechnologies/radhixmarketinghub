import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { startBullMqWorkers } from './worker-runtime';

async function bootstrapWorker() {
  const logger = new Logger('WorkerBootstrap');
  const app = await NestFactory.createApplicationContext(AppModule);
  const stopWorkers = await startBullMqWorkers(app);

  const shutdown = async (signal: string) => {
    logger.log(`Received ${signal}, closing BullMQ workers gracefully...`);
    await stopWorkers();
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
