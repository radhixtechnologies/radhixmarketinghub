import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ConsentStatus, LeadStatus, TaskStatus } from '@prisma/client';
import { Response } from 'express';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import {
  BulkAssignContactsInput,
  BulkTagContactsInput,
  CreateContactInput,
  CreateFollowUpInput,
  MergeContactsInput,
  UpdateContactInput,
  bulkAssignContactsSchema,
  bulkTagContactsSchema,
  createContactSchema,
  createFollowUpSchema,
  mergeContactsSchema,
  updateContactSchema,
} from '@radhix/validation';
import { z } from 'zod';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UsersService } from '../users/users.service';
import { ContactsService } from './contacts.service';

const noteSchema = z.object({ note: z.string().trim().min(1).max(4000) });
const taskStatusSchema = z.object({ status: z.nativeEnum(TaskStatus) });

@ApiTags('Contacts')
@Controller('contacts')
export class ContactsController {
  constructor(
    private readonly contactsService: ContactsService,
    private readonly usersService: UsersService,
  ) {}

  @Get()
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.VIEW))
  list(
    @CurrentUser() user: AuthenticatedUserProfile,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('search') search?: string,
    @Query('leadStatus') leadStatus?: LeadStatus,
    @Query('tagId') tagId?: string,
    @Query('assignedToId') assignedToId?: string,
    @Query('city') city?: string,
    @Query('interestedService') interestedService?: string,
    @Query('leadSource') leadSource?: string,
    @Query('whatsappConsent') whatsappConsent?: ConsentStatus,
    @Query('emailConsent') emailConsent?: ConsentStatus,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder: 'asc' | 'desc' = 'desc',
  ) {
    return this.contactsService.list(
      {
        page: Math.max(1, Number(page) || 1),
        limit: Math.min(100, Math.max(1, Number(limit) || 20)),
        search,
        leadStatus,
        tagId,
        assignedToId,
        city,
        interestedService,
        leadSource,
        whatsappConsent,
        emailConsent,
        sortBy,
        sortOrder,
      },
      user,
    );
  }

  @Get('assignees')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.VIEW))
  listAssignees() {
    return this.usersService.listActiveAssignees();
  }

  @Get('duplicates')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT))
  findDuplicates() {
    return this.contactsService.findDuplicates();
  }

  @Get('export')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EXPORT))
  async exportContacts(
    @Query('format') format: 'csv' | 'xlsx' = 'csv',
    @Query('search') search: string | undefined,
    @Query('leadStatus') leadStatus: LeadStatus | undefined,
    @Query('tagId') tagId: string | undefined,
    @CurrentUser() user: AuthenticatedUserProfile,
    @Res() res: Response,
  ) {
    const file = await this.contactsService.exportContacts(
      format === 'xlsx' ? 'xlsx' : 'csv',
      { search, leadStatus, tagId },
      user,
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.send(file.buffer);
  }

  @Get(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.VIEW))
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.contactsService.findOne(id, user);
  }

  @Post()
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.CREATE))
  create(
    @Body(new ZodValidationPipe(createContactSchema)) body: CreateContactInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.contactsService.create(body, user);
  }

  @Patch(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT))
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateContactSchema)) body: UpdateContactInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.contactsService.update(id, body, user);
  }

  @Delete(':id')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.DELETE))
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUserProfile) {
    return this.contactsService.softDelete(id, user);
  }

  @Post('bulk/tag')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT))
  bulkTag(
    @Body(new ZodValidationPipe(bulkTagContactsSchema)) body: BulkTagContactsInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.contactsService.bulkTag(body, user);
  }

  @Post('bulk/assign')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT))
  bulkAssign(
    @Body(new ZodValidationPipe(bulkAssignContactsSchema)) body: BulkAssignContactsInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.contactsService.bulkAssign(body, user);
  }

  @Post('merge')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT))
  merge(
    @Body(new ZodValidationPipe(mergeContactsSchema)) body: MergeContactsInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.contactsService.mergeDuplicates(body, user);
  }

  @Post(':id/notes')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT))
  addNote(
    @Param('id') contactId: string,
    @Body(new ZodValidationPipe(noteSchema)) body: { note: string },
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.contactsService.addNote(contactId, body.note, user);
  }

  @Post(':id/follow-ups')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT))
  addFollowUp(
    @Param('id') contactId: string,
    @Body(new ZodValidationPipe(createFollowUpSchema)) body: CreateFollowUpInput,
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.contactsService.addFollowUp(contactId, body, user);
  }

  @Patch('follow-ups/:taskId')
  @RequirePermissions(buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT))
  updateFollowUpStatus(
    @Param('taskId') taskId: string,
    @Body(new ZodValidationPipe(taskStatusSchema)) body: { status: TaskStatus },
    @CurrentUser() user: AuthenticatedUserProfile,
  ) {
    return this.contactsService.updateFollowUpStatus(taskId, body.status, user);
  }
}
