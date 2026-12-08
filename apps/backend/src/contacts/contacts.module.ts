import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { ContactsController } from './contacts.controller';
import { ContactsService } from './contacts.service';
import { EligibilityService } from './eligibility.service';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { SuppressionController } from './suppression.controller';
import { SuppressionService } from './suppression.service';

@Module({
  imports: [UsersModule],
  controllers: [SuppressionController, ImportsController, ContactsController],
  providers: [ContactsService, EligibilityService, SuppressionService, ImportsService],
  exports: [ContactsService, EligibilityService, SuppressionService],
})
export class ContactsModule {}
