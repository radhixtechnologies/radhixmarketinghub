import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  UpdateBackupSettingsInput,
  UpdateGeneralSettingsInput,
  UpdateSecuritySettingsInput,
  UpdateSendingLimitsInput,
} from '@radhix/validation';

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getSettings() {
    let settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    if (!settings) {
      settings = await this.prisma.systemSetting.create({ data: { key: 'GLOBAL' } });
    }
    return {
      ...settings,
      monthlyBudgetInr: Number(settings.monthlyBudgetInr),
    };
  }

  async updateGeneral(input: UpdateGeneralSettingsInput, userId: string) {
    const updated = await this.prisma.systemSetting.upsert({
      where: { key: 'GLOBAL' },
      update: {
        companyName: input.companyName,
        applicationName: input.applicationName,
        tagline: input.tagline,
        timezone: input.timezone,
        currency: input.currency,
        defaultSenderName: input.defaultSenderName,
        defaultSenderEmail: input.defaultSenderEmail || null,
        campaignApprovalRequired: input.campaignApprovalRequired,
      },
      create: {
        key: 'GLOBAL',
        companyName: input.companyName,
        applicationName: input.applicationName,
        tagline: input.tagline,
        timezone: input.timezone,
        currency: input.currency,
        defaultSenderName: input.defaultSenderName,
        defaultSenderEmail: input.defaultSenderEmail || null,
        campaignApprovalRequired: input.campaignApprovalRequired,
      },
    });

    await this.auditService.log({
      userId,
      action: 'SETTINGS_GENERAL_UPDATED',
      resource: 'settings',
      resourceId: updated.id,
      summary: 'Updated general platform settings',
    });

    return { ...updated, monthlyBudgetInr: Number(updated.monthlyBudgetInr) };
  }

  async updateSendingLimits(input: UpdateSendingLimitsInput, userId: string) {
    const updated = await this.prisma.systemSetting.upsert({
      where: { key: 'GLOBAL' },
      update: {
        monthlyCombinedTarget: input.monthlyCombinedTarget,
        whatsappMonthlyTarget: input.whatsappMonthlyTarget,
        emailMonthlyTarget: input.emailMonthlyTarget,
        monthlyBudgetInr: input.monthlyBudgetInr,
        whatsappDailyLimit: input.whatsappDailyLimit,
        emailDailyLimit: input.emailDailyLimit,
        warningThresholdPercent: input.warningThresholdPercent,
        enableLiveDispatch: input.enableLiveDispatch,
      },
      create: {
        key: 'GLOBAL',
        monthlyCombinedTarget: input.monthlyCombinedTarget,
        whatsappMonthlyTarget: input.whatsappMonthlyTarget,
        emailMonthlyTarget: input.emailMonthlyTarget,
        monthlyBudgetInr: input.monthlyBudgetInr,
        whatsappDailyLimit: input.whatsappDailyLimit,
        emailDailyLimit: input.emailDailyLimit,
        warningThresholdPercent: input.warningThresholdPercent,
        enableLiveDispatch: input.enableLiveDispatch,
      },
    });

    await this.auditService.log({
      userId,
      action: 'SETTINGS_LIMITS_UPDATED',
      resource: 'settings',
      resourceId: updated.id,
      summary: `Updated sending limits (monthly target ${input.monthlyCombinedTarget}, live dispatch ${input.enableLiveDispatch ? 'ENABLED' : 'DISABLED'})`,
    });

    return { ...updated, monthlyBudgetInr: Number(updated.monthlyBudgetInr) };
  }

  async updateSecurity(input: UpdateSecuritySettingsInput, userId: string) {
    const updated = await this.prisma.systemSetting.upsert({
      where: { key: 'GLOBAL' },
      update: {
        sessionTimeoutMinutes: input.sessionTimeoutMinutes,
        refreshSessionDays: input.refreshSessionDays,
        requireTwoFactorAdmins: input.requireTwoFactorForAdmins,
        maxFailedLoginAttempts: input.maxFailedLoginAttempts,
        lockoutDurationMinutes: input.lockoutDurationMinutes,
        webhookRetentionDays: input.webhookRetentionDays,
        auditRetentionDays: input.auditRetentionDays,
      },
      create: {
        key: 'GLOBAL',
        sessionTimeoutMinutes: input.sessionTimeoutMinutes,
        refreshSessionDays: input.refreshSessionDays,
        requireTwoFactorAdmins: input.requireTwoFactorForAdmins,
        maxFailedLoginAttempts: input.maxFailedLoginAttempts,
        lockoutDurationMinutes: input.lockoutDurationMinutes,
        webhookRetentionDays: input.webhookRetentionDays,
        auditRetentionDays: input.auditRetentionDays,
      },
    });

    await this.auditService.log({
      userId,
      action: 'SETTINGS_SECURITY_UPDATED',
      resource: 'settings',
      resourceId: updated.id,
      summary: 'Updated platform security and retention settings',
    });

    return { ...updated, monthlyBudgetInr: Number(updated.monthlyBudgetInr) };
  }

  async updateBackup(input: UpdateBackupSettingsInput, userId: string) {
    const updated = await this.prisma.systemSetting.upsert({
      where: { key: 'GLOBAL' },
      update: {
        autoBackupEnabled: input.autoBackupEnabled,
        backupFrequencyCron: input.backupFrequencyCron,
        backupRetentionCount: input.backupRetentionCount,
        backupStoragePath: input.backupStoragePath,
      },
      create: {
        key: 'GLOBAL',
        autoBackupEnabled: input.autoBackupEnabled,
        backupFrequencyCron: input.backupFrequencyCron,
        backupRetentionCount: input.backupRetentionCount,
        backupStoragePath: input.backupStoragePath,
      },
    });

    await this.auditService.log({
      userId,
      action: 'SETTINGS_BACKUP_UPDATED',
      resource: 'settings',
      resourceId: updated.id,
      summary: 'Updated automated PostgreSQL backup settings',
    });

    return { ...updated, monthlyBudgetInr: Number(updated.monthlyBudgetInr) };
  }
}
