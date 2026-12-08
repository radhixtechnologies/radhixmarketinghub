import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ChannelType, SuppressionReason } from '@prisma/client';
import { Public, SkipCsrf } from '../common/decorators';
import { SuppressionService } from '../contacts/suppression.service';
import { PrismaService } from '../prisma/prisma.service';
import { SesV2Service } from './ses-v2.service';

@ApiTags('Email Unsubscribe')
@Controller('email/unsubscribe')
export class UnsubscribeController {
  constructor(
    private readonly sesService: SesV2Service,
    private readonly suppressionService: SuppressionService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Get()
  async handleGetUnsubscribe(@Query('token') token?: string) {
    const result = await this.processUnsubscribe(token);
    return {
      __raw: `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;padding:40px;text-align:center;color:#1f2937;"><h2>You are unsubscribed</h2><p>${result.email} has been permanently removed from Radhix Technologies marketing email lists.</p></body></html>`,
    };
  }

  @Public()
  @SkipCsrf()
  @Post()
  @HttpCode(HttpStatus.OK)
  async handleOneClickUnsubscribe(@Query('token') token?: string) {
    return this.processUnsubscribe(token);
  }

  private async processUnsubscribe(token?: string) {
    if (!token) {
      throw new BadRequestException('Unsubscribe token is missing');
    }
    const verified = this.sesService.verifyUnsubscribeToken(token);
    if (!verified) {
      throw new BadRequestException('Invalid or tampered unsubscribe token');
    }

    await this.suppressionService.suppressIdentifier({
      channel: ChannelType.EMAIL,
      identifier: verified.email,
      reason: SuppressionReason.UNSUBSCRIBED,
      source: 'Email Unsubscribe Link',
      contactId: verified.contactId,
      notes: verified.campaignId
        ? `Unsubscribed from campaign ${verified.campaignId}`
        : 'Global email unsubscribe',
    });

    if (verified.campaignId) {
      await this.prisma.campaignRecipient.updateMany({
        where: {
          campaignId: verified.campaignId,
          contactId: verified.contactId,
        },
        data: {
          unsubscribedAt: new Date(),
        },
      });
    }

    return { unsubscribed: true, email: verified.email };
  }
}
