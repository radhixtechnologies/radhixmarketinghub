import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { startBullMqWorkers } from './worker-runtime';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  app.set('trust proxy', 1);
  const configService = app.get(ConfigService);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());
  // Amazon SNS delivers HTTP/HTTPS webhook payloads with Content-Type: text/plain; charset=UTF-8.
  app.useBodyParser('text', { type: 'text/plain' });

  const appUrl = configService.get<string>('APP_URL') || 'http://localhost:5173';
  app.enableCors({
    origin: appUrl.split(',').map((origin) => origin.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  });

  app.getHttpAdapter()
    .getInstance()
    .get('/', (_req: Request, res: Response) => {
      res.status(200).json({
        status: 'ok',
        service: 'radhix-marketing-hub-api',
        health: '/api/v1/health',
      });
    });

  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();

  if (configService.get<string>('EMBED_WORKER_IN_API') === 'true') {
    const stopWorkers = await startBullMqWorkers(app);
    app.getHttpServer().once('close', () => {
      void stopWorkers();
    });
    logger.log('Embedded BullMQ worker runtime enabled inside API process.');
  }

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Radhix Marketing Hub API')
    .setDescription(
      'Internal Marketing Automation Platform API for Radhix Technologies (Pvt Ltd) — The Next Technology Frontier',
    )
    .setVersion('1.0.0')
    .addCookieAuth('radhix_access_token')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(configService.get<string>('PORT') || 4000);
  await app.listen(port);
  logger.log(`Radhix Marketing Hub API listening on http://localhost:${port}/api/v1`);
  logger.log(`Swagger API documentation at http://localhost:${port}/api/docs`);
}

bootstrap().catch((err) => {
  console.error('Failed to start Radhix Marketing Hub API:', err);
  process.exit(1);
});
