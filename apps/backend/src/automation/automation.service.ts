import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  AutomationTrigger,
  ChannelType,
  ConsentStatus,
  NotificationType,
  Prisma,
  TaskStatus,
} from '@prisma/client';
import { AuthenticatedUserProfile, RoleCode } from '@radhix/shared-types';
import { CreateAutomationRuleInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto.service';
import { EligibilityService } from '../contacts/eligibility.service';
import { EmailAccountsService } from '../email/email-accounts.service';
import { SesV2Service } from '../email/ses-v2.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { MetaCloudApiService } from '../whatsapp/meta-cloud-api.service';
import { WhatsAppAccountsService } from '../whatsapp/whatsapp-accounts.service';

interface RuleConditions {
  tagId?: string;
  leadStatus?: string;
  whatsappConsent?: string;
  emailConsent?: string;
  assignedToId?: string;
  channelRequired?: 'WHATSAPP' | 'EMAIL';
}

interface RuleAction {
  type:
    | 'CREATE_FOLLOW_UP_TASK'
    | 'ASSIGN_EMPLOYEE'
    | 'SEND_INTERNAL_NOTIFICATION'
    | 'SEND_ELIGIBLE_EMAIL'
    | 'SEND_APPROVED_WHATSAPP_TEMPLATE';
  title?: string;
  message?: string;
  dueOffsetHours?: number;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  assignedToId?: string;
  emailTemplateId?: string;
  whatsappTemplateId?: string;
}

@Injectable()
export class AutomationService {
  private readonly logger = new Logger(AutomationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: CryptoService,
    private readonly eligibilityService: EligibilityService,
    private readonly notificationsService: NotificationsService,
    private readonly emailAccountsService: EmailAccountsService,
    private readonly sesService: SesV2Service,
    private readonly whatsAppAccountsService: WhatsAppAccountsService,
    private readonly metaApi: MetaCloudApiService,
    private readonly auditService: AuditService,
  ) {}

  async listRules() {
    return this.prisma.automationRule.findMany({
      include: {
        createdBy: { select: { firstName: true, lastName: true } },
        _count: { select: { executions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createRule(input: CreateAutomationRuleInput, user: AuthenticatedUserProfile) {
    const rule = await this.prisma.automationRule.create({
      data: {
        name: input.name,
        description: input.description || null,
        trigger: input.trigger as AutomationTrigger,
        conditions: input.conditions as Prisma.InputJsonValue,
        actions: input.actions as unknown as Prisma.InputJsonValue,
        isEnabled: input.isEnabled,
        createdById: user.id,
      },
    });

    await this.auditService.log({
      userId: user.id,
      action: 'AUTOMATION_RULE_CREATED',
      resource: 'automation',
      resourceId: rule.id,
      summary: `Created automation rule "${rule.name}" on trigger ${rule.trigger}`,
    });

    return rule;
  }

  async updateRule(
    id: string,
    input: Partial<CreateAutomationRuleInput>,
    user: AuthenticatedUserProfile,
  ) {
    const existing = await this.prisma.automationRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Automation rule not found');

    const updated = await this.prisma.automationRule.update({
      where: { id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.trigger ? { trigger: input.trigger as AutomationTrigger } : {}),
        ...(input.conditions ? { conditions: input.conditions as Prisma.InputJsonValue } : {}),
        ...(input.actions ? { actions: input.actions as unknown as Prisma.InputJsonValue } : {}),
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
      },
    });

    await this.auditService.log({
      userId: user.id,
      action: 'AUTOMATION_RULE_UPDATED',
      resource: 'automation',
      resourceId: id,
      summary: `Updated automation rule "${updated.name}"`,
    });

    return updated;
  }

  async toggleRule(id: string, isEnabled: boolean, user: AuthenticatedUserProfile) {
    const existing = await this.prisma.automationRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Automation rule not found');

    const updated = await this.prisma.automationRule.update({
      where: { id },
      data: { isEnabled },
    });

    await this.auditService.log({
      userId: user.id,
      action: isEnabled ? 'AUTOMATION_ENABLED' : 'AUTOMATION_DISABLED',
      resource: 'automation',
      resourceId: id,
      summary: `${isEnabled ? 'Enabled' : 'Disabled'} automation rule "${updated.name}"`,
    });

    return updated;
  }

  async deleteRule(id: string, user: AuthenticatedUserProfile) {
    const existing = await this.prisma.automationRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Automation rule not found');

    await this.prisma.automationRule.delete({ where: { id } });
    await this.auditService.log({
      userId: user.id,
      action: 'AUTOMATION_DELETED',
      resource: 'automation',
      resourceId: id,
      summary: `Deleted automation rule "${existing.name}"`,
    });
    return { deleted: true, id };
  }

  async listLogs(page = 1, limit = 30) {
    const [items, total] = await Promise.all([
      this.prisma.automationExecution.findMany({
        include: {
          rule: { select: { id: true, name: true, trigger: true } },
        },
        orderBy: { executedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.automationExecution.count(),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async listFollowUps(currentUser: AuthenticatedUserProfile, status?: TaskStatus) {
    const isSalesScoped = currentUser.role.code === RoleCode.SALES_EXECUTIVE;
    return this.prisma.followUpTask.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(isSalesScoped ? { assignedToId: currentUser.id } : {}),
      },
      include: {
        contact: {
          select: { id: true, firstName: true, lastName: true, phone: true, email: true },
        },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { dueAt: 'asc' },
      take: 100,
    });
  }

  async evaluateTrigger(params: {
    trigger: AutomationTrigger;
    contactId: string;
    eventKey: string;
    depth?: number;
    payload?: Record<string, unknown>;
  }): Promise<void> {
    const depth = params.depth ?? 0;
    // Loop prevention guard: stop recursive automation chains beyond depth 1
    if (depth > 1) {
      this.logger.warn(`Automation depth guard triggered for contact ${params.contactId}`);
      return;
    }

    const rules = await this.prisma.automationRule.findMany({
      where: { trigger: params.trigger, isEnabled: true },
    });
    if (rules.length === 0) return;

    const contact = await this.prisma.contact.findFirst({
      where: { id: params.contactId, deletedAt: null },
      include: {
        tags: true,
        consents: true,
      },
    });
    if (!contact) return;

    for (const rule of rules) {
      const dedupeKey = this.cryptoService.sha256(
        `${rule.id}:${contact.id}:${params.trigger}:${params.eventKey}`,
      );

      const alreadyExecuted = await this.prisma.automationExecution.findUnique({
        where: { dedupeKey },
      });
      if (alreadyExecuted) continue;

      const conditions = (rule.conditions as RuleConditions) || {};
      if (!this.matchesConditions(contact, conditions)) {
        continue;
      }

      const actions = (rule.actions as unknown as RuleAction[]) || [];
      const results: Array<{ action: string; status: string; detail?: string }> = [];
      let status = 'SUCCESS';
      let errorMessage: string | null = null;

      try {
        for (const action of actions) {
          const outcome = await this.executeAction(contact, action);
          results.push(outcome);
        }
      } catch (err) {
        status = 'FAILED';
        errorMessage = err instanceof Error ? err.message : 'Automation action failed';
      }

      await this.prisma.automationExecution.create({
        data: {
          ruleId: rule.id,
          contactId: contact.id,
          dedupeKey,
          triggerPayload: (params.payload as Prisma.InputJsonValue) ?? undefined,
          status,
          actionResults: results as unknown as Prisma.InputJsonValue,
          errorMessage,
        },
      });
    }
  }

  async processDueFollowUpTasks(): Promise<void> {
    const dueTasks = await this.prisma.followUpTask.findMany({
      where: {
        status: TaskStatus.OPEN,
        dueAt: { lte: new Date() },
      },
      take: 20,
    });

    for (const task of dueTasks) {
      await this.evaluateTrigger({
        trigger: AutomationTrigger.FOLLOW_UP_DATE_REACHED,
        contactId: task.contactId,
        eventKey: `task-${task.id}`,
        payload: { taskId: task.id, dueAt: task.dueAt.toISOString() },
      });
    }
  }

  private matchesConditions(
    contact: {
      leadStatus: string;
      assignedToId: string | null;
      normalizedPhone: string | null;
      normalizedEmail: string | null;
      tags: Array<{ tagId: string }>;
      consents: Array<{ channel: ChannelType; status: ConsentStatus }>;
    },
    cond: RuleConditions,
  ): boolean {
    if (cond.tagId && !contact.tags.some((t) => t.tagId === cond.tagId)) {
      return false;
    }
    if (cond.leadStatus && contact.leadStatus !== cond.leadStatus) {
      return false;
    }
    if (cond.assignedToId && contact.assignedToId !== cond.assignedToId) {
      return false;
    }
    if (cond.whatsappConsent) {
      const wa =
        contact.consents.find((c) => c.channel === ChannelType.WHATSAPP)?.status ||
        ConsentStatus.UNKNOWN;
      if (wa !== cond.whatsappConsent) return false;
    }
    if (cond.emailConsent) {
      const em =
        contact.consents.find((c) => c.channel === ChannelType.EMAIL)?.status ||
        ConsentStatus.UNKNOWN;
      if (em !== cond.emailConsent) return false;
    }
    if (cond.channelRequired === 'WHATSAPP' && !contact.normalizedPhone) {
      return false;
    }
    if (cond.channelRequired === 'EMAIL' && !contact.normalizedEmail) {
      return false;
    }
    return true;
  }

  private async executeAction(
    contact: {
      id: string;
      firstName: string;
      lastName: string | null;
      companyName: string | null;
      email: string | null;
      phone: string | null;
      city: string | null;
      interestedService: string | null;
      assignedToId: string | null;
    },
    action: RuleAction,
  ): Promise<{ action: string; status: string; detail?: string }> {
    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });

    switch (action.type) {
      case 'CREATE_FOLLOW_UP_TASK': {
        const dueAt = new Date(Date.now() + (action.dueOffsetHours || 24) * 3600_000);
        await this.prisma.followUpTask.create({
          data: {
            contactId: contact.id,
            assignedToId: action.assignedToId || contact.assignedToId || null,
            title: action.title || `Follow up with ${contact.firstName}`,
            description: action.message || null,
            dueAt,
            priority: action.priority || 'MEDIUM',
          },
        });
        return { action: action.type, status: 'EXECUTED' };
      }

      case 'ASSIGN_EMPLOYEE': {
        if (!action.assignedToId) {
          return { action: action.type, status: 'SKIPPED', detail: 'No assignee specified' };
        }
        await this.prisma.contact.update({
          where: { id: contact.id },
          data: { assignedToId: action.assignedToId },
        });
        return { action: action.type, status: 'EXECUTED' };
      }

      case 'SEND_INTERNAL_NOTIFICATION': {
        const targetUserId = action.assignedToId || contact.assignedToId;
        if (targetUserId) {
          await this.notificationsService.createForUser({
            userId: targetUserId,
            type: NotificationType.NEW_LEAD_ENQUIRY,
            title: action.title || `Automation Alert: ${contact.firstName}`,
            message: action.message || `Action triggered for ${contact.firstName}.`,
            linkUrl: `/contacts/${contact.id}`,
          });
        } else {
          await this.notificationsService.notifyRoleCodes(
            [RoleCode.SUPER_ADMIN, RoleCode.MARKETING_MANAGER],
            {
              type: NotificationType.NEW_LEAD_ENQUIRY,
              title: action.title || `Automation Alert: ${contact.firstName}`,
              message: action.message || `Action triggered for ${contact.firstName}.`,
              linkUrl: `/contacts/${contact.id}`,
            },
          );
        }
        return { action: action.type, status: 'EXECUTED' };
      }

      case 'SEND_ELIGIBLE_EMAIL': {
        const eligibility = await this.eligibilityService.checkContactEligibility(
          contact.id,
          ChannelType.EMAIL,
        );
        if (!eligibility.eligible || !eligibility.destination) {
          return { action: action.type, status: 'BLOCKED', detail: eligibility.reason };
        }
        if (!settings?.enableLiveDispatch) {
          return { action: action.type, status: 'SANDBOX_SKIPPED', detail: 'Live dispatch disabled' };
        }
        const defaultAccount = await this.prisma.emailAccount.findFirst({
          where: { isActive: true },
          orderBy: { isDefault: 'desc' },
        });
        const tpl = action.emailTemplateId
          ? await this.prisma.emailTemplate.findUnique({ where: { id: action.emailTemplateId } })
          : null;
        if (!defaultAccount || !tpl) {
          return { action: action.type, status: 'SKIPPED', detail: 'Missing SES account or template' };
        }
        const creds = await this.emailAccountsService.getDecryptedCredentials(defaultAccount.id);
        const token = this.sesService.signUnsubscribeToken({
          contactId: contact.id,
          email: eligibility.destination,
        });
        const unsub = this.sesService.buildUnsubscribeUrl(token);
        const rendered = this.sesService.renderPersonalizedContent({
          subject: tpl.subject,
          htmlContent: tpl.htmlContent,
          textContent: tpl.textContent,
          unsubscribeUrl: unsub,
          contact,
        });
        await this.sesService.sendEmail({
          awsRegion: creds.awsRegion,
          awsAccessKeyId: creds.awsAccessKeyId,
          awsSecretAccessKey: creds.awsSecretAccessKey,
          fromEmail: defaultAccount.senderEmail,
          fromName: defaultAccount.senderName,
          toEmail: eligibility.destination,
          subject: rendered.subject,
          htmlBody: rendered.html,
          textBody: rendered.text,
          configurationSet: defaultAccount.configurationSet,
          unsubscribeUrl: unsub,
        });
        return { action: action.type, status: 'EXECUTED' };
      }

      case 'SEND_APPROVED_WHATSAPP_TEMPLATE': {
        const eligibility = await this.eligibilityService.checkContactEligibility(
          contact.id,
          ChannelType.WHATSAPP,
        );
        if (!eligibility.eligible || !eligibility.destination) {
          return { action: action.type, status: 'BLOCKED', detail: eligibility.reason };
        }
        if (!settings?.enableLiveDispatch) {
          return { action: action.type, status: 'SANDBOX_SKIPPED', detail: 'Live dispatch disabled' };
        }
        const tpl = action.whatsappTemplateId
          ? await this.prisma.whatsAppTemplate.findUnique({
              where: { id: action.whatsappTemplateId },
            })
          : null;
        if (!tpl || tpl.status.toUpperCase() !== 'APPROVED') {
          return { action: action.type, status: 'BLOCKED', detail: 'Template missing or not APPROVED' };
        }
        const creds = await this.whatsAppAccountsService.getDecryptedCredentials(tpl.accountId);
        await this.metaApi.sendTemplateMessage({
          graphApiVersion: creds.account.graphApiVersion,
          phoneNumberId: creds.account.phoneNumberId,
          accessToken: creds.accessToken,
          toPhone: eligibility.destination,
          templateName: tpl.name,
          languageCode: tpl.language,
          bodyParameters: tpl.variablesCount > 0 ? [contact.firstName] : undefined,
        });
        return { action: action.type, status: 'EXECUTED' };
      }
    }
  }
}
