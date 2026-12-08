import { Module } from '@nestjs/common';
import { ContactsModule } from '../contacts/contacts.module';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

@Module({
  imports: [ContactsModule, WhatsAppModule],
  controllers: [WebhooksController],
  providers: [WebhooksService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
