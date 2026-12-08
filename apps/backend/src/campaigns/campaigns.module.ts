import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { ScheduledCampaignsController } from './scheduled-campaigns.controller';
import { ScheduledCampaignsService } from './scheduled-campaigns.service';

@Module({
  imports: [WhatsAppModule, EmailModule],
  controllers: [CampaignsController, ScheduledCampaignsController],
  providers: [CampaignsService, ScheduledCampaignsService],
  exports: [CampaignsService, ScheduledCampaignsService],
})
export class CampaignsModule {}
