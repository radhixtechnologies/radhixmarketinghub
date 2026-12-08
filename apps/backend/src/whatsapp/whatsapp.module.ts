import { Module } from '@nestjs/common';
import { ContactsModule } from '../contacts/contacts.module';
import { MetaCloudApiService } from './meta-cloud-api.service';
import { WhatsAppAccountsController } from './whatsapp-accounts.controller';
import { WhatsAppAccountsService } from './whatsapp-accounts.service';
import { WhatsAppCampaignsController } from './whatsapp-campaigns.controller';
import { WhatsAppCampaignsService } from './whatsapp-campaigns.service';
import { WhatsAppInboxController } from './whatsapp-inbox.controller';
import { WhatsAppInboxService } from './whatsapp-inbox.service';
import { WhatsAppTemplatesController } from './whatsapp-templates.controller';
import { WhatsAppTemplatesService } from './whatsapp-templates.service';

@Module({
  imports: [ContactsModule],
  controllers: [
    WhatsAppAccountsController,
    WhatsAppTemplatesController,
    WhatsAppCampaignsController,
    WhatsAppInboxController,
  ],
  providers: [
    MetaCloudApiService,
    WhatsAppAccountsService,
    WhatsAppTemplatesService,
    WhatsAppCampaignsService,
    WhatsAppInboxService,
  ],
  exports: [
    MetaCloudApiService,
    WhatsAppAccountsService,
    WhatsAppTemplatesService,
    WhatsAppCampaignsService,
    WhatsAppInboxService,
  ],
})
export class WhatsAppModule {}
