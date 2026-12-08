import { Module } from '@nestjs/common';
import { ContactsModule } from '../contacts/contacts.module';
import { EmailAccountsController } from './email-accounts.controller';
import { EmailAccountsService } from './email-accounts.service';
import { EmailCampaignsController } from './email-campaigns.controller';
import { EmailCampaignsService } from './email-campaigns.service';
import { EmailTemplatesController } from './email-templates.controller';
import { EmailTemplatesService } from './email-templates.service';
import { SesV2Service } from './ses-v2.service';
import { UnsubscribeController } from './unsubscribe.controller';

@Module({
  imports: [ContactsModule],
  controllers: [
    EmailAccountsController,
    EmailTemplatesController,
    EmailCampaignsController,
    UnsubscribeController,
  ],
  providers: [
    SesV2Service,
    EmailAccountsService,
    EmailTemplatesService,
    EmailCampaignsService,
  ],
  exports: [
    SesV2Service,
    EmailAccountsService,
    EmailTemplatesService,
    EmailCampaignsService,
  ],
})
export class EmailModule {}
