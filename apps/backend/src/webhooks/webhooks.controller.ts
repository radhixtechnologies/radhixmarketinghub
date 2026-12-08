import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PermissionAction, PermissionResource, buildPermissionKey } from '@radhix/shared-types';
import { Public, RequirePermissions, SkipCsrf } from '../common/decorators';
import { WebhooksService } from './webhooks.service';

@ApiTags('Webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Public()
  @Get('meta/whatsapp')
  async verifyMetaWebhook(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') verifyToken?: string,
    @Query('hub.challenge') challenge?: string,
  ) {
    const verifiedChallenge = await this.webhooksService.verifyMetaChallenge({
      mode,
      verifyToken,
      challenge,
    });
    return { __raw: verifiedChallenge };
  }

  @Public()
  @SkipCsrf()
  @Post('meta/whatsapp')
  @HttpCode(HttpStatus.OK)
  async handleMetaWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() body: Record<string, unknown>,
    @Headers('x-hub-signature-256') signatureHeader?: string,
  ) {
    return this.webhooksService.ingestMetaWebhook(
      req.rawBody,
      body as never,
      signatureHeader,
    );
  }

  @Public()
  @SkipCsrf()
  @Post('ses/events')
  @HttpCode(HttpStatus.OK)
  async handleSesSnsEvents(@Body() body: Record<string, unknown> | string) {
    return this.webhooksService.ingestSesSnsWebhook(body);
  }

  @Get('events')
  @RequirePermissions(
    buildPermissionKey(PermissionResource.INTEGRATIONS, PermissionAction.VIEW),
  )
  listEvents(@Query('page') page = '1', @Query('limit') limit = '30') {
    return this.webhooksService.listEvents(
      Math.max(1, Number(page) || 1),
      Math.min(100, Math.max(1, Number(limit) || 30)),
    );
  }
}
