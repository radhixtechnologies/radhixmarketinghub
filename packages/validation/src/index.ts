import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid work email address').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Authenticator code must be 6 digits')
    .optional()
    .or(z.literal('')),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid work email address').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, 'Invalid reset token'),
  newPassword: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[a-z]/, 'Password must contain a lowercase letter')
    .regex(/\d/, 'Password must contain a number')
    .regex(/[^A-Za-z0-9]/, 'Password must contain a special character'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[a-z]/, 'Password must contain a lowercase letter')
    .regex(/\d/, 'Password must contain a number')
    .regex(/[^A-Za-z0-9]/, 'Password must contain a special character'),
});

export const twoFactorCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter a valid 6-digit verification code'),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  sortBy: z.string().trim().max(50).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const updateGeneralSettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  applicationName: z.string().trim().min(2).max(120),
  tagline: z.string().trim().min(2).max(200),
  timezone: z.string().trim().min(2).max(80),
  currency: z.string().trim().min(3).max(10),
  defaultSenderName: z.string().trim().min(2).max(120),
  defaultSenderEmail: z.string().trim().email().or(z.literal('')).optional(),
  campaignApprovalRequired: z.boolean(),
});

export const updateSendingLimitsSchema = z.object({
  monthlyCombinedTarget: z.coerce.number().int().min(100).max(10000000),
  whatsappMonthlyTarget: z.coerce.number().int().min(0).max(10000000),
  emailMonthlyTarget: z.coerce.number().int().min(0).max(10000000),
  monthlyBudgetInr: z.coerce.number().min(0).max(100000000),
  whatsappDailyLimit: z.coerce.number().int().min(1).max(1000000),
  emailDailyLimit: z.coerce.number().int().min(1).max(1000000),
  warningThresholdPercent: z.coerce.number().int().min(50).max(99),
  enableLiveDispatch: z.boolean(),
});

export const updateSecuritySettingsSchema = z.object({
  sessionTimeoutMinutes: z.coerce.number().int().min(5).max(1440),
  refreshSessionDays: z.coerce.number().int().min(1).max(90),
  requireTwoFactorForAdmins: z.boolean(),
  maxFailedLoginAttempts: z.coerce.number().int().min(3).max(20),
  lockoutDurationMinutes: z.coerce.number().int().min(5).max(1440),
  webhookRetentionDays: z.coerce.number().int().min(7).max(365),
  auditRetentionDays: z.coerce.number().int().min(30).max(3650),
});

export const updateBackupSettingsSchema = z.object({
  autoBackupEnabled: z.boolean(),
  backupFrequencyCron: z.string().trim().min(5).max(50),
  backupRetentionCount: z.coerce.number().int().min(3).max(365),
  backupStoragePath: z.string().trim().min(1).max(255),
});

// ============================================================================
// PHASE 2: CONTACT CRM VALIDATION SCHEMAS
// ============================================================================

export const leadStatusEnum = z.enum([
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'PROPOSAL_SENT',
  'FOLLOW_UP',
  'CONVERTED',
  'LOST',
]);

export const consentStatusEnum = z.enum(['OPTED_IN', 'OPTED_OUT', 'UNKNOWN']);
export const channelTypeEnum = z.enum(['WHATSAPP', 'EMAIL']);

export const contactCustomFieldSchema = z.object({
  fieldKey: z.string().trim().min(1).max(60),
  fieldName: z.string().trim().min(1).max(80),
  fieldType: z.enum(['text', 'number', 'date', 'url', 'boolean']).default('text'),
  value: z.string().trim().max(500),
});

export const createContactSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().max(100).optional().or(z.literal('')),
  companyName: z.string().trim().max(150).optional().or(z.literal('')),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
  website: z.string().trim().max(255).optional().or(z.literal('')),
  city: z.string().trim().max(100).optional().or(z.literal('')),
  state: z.string().trim().max(100).optional().or(z.literal('')),
  country: z.string().trim().max(100).default('India'),
  leadSource: z.string().trim().max(100).optional().or(z.literal('')),
  interestedService: z.string().trim().max(120).optional().or(z.literal('')),
  leadStatus: leadStatusEnum.default('NEW'),
  assignedToId: z.string().uuid().optional().nullable().or(z.literal('')),
  notes: z.string().trim().max(4000).optional().or(z.literal('')),
  tagIds: z.array(z.string().uuid()).optional().default([]),
  customFields: z.array(contactCustomFieldSchema).optional().default([]),
  whatsappConsentStatus: consentStatusEnum.default('UNKNOWN'),
  emailConsentStatus: consentStatusEnum.default('UNKNOWN'),
  consentSource: z.string().trim().max(120).optional().or(z.literal('')),
  consentEvidence: z.string().trim().max(500).optional().or(z.literal('')),
  allowDuplicate: z.boolean().optional().default(false),
});

export const updateContactSchema = createContactSchema.partial();

export const createTagSchema = z.object({
  name: z.string().trim().min(2, 'Tag name must be at least 2 characters').max(60),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code')
    .default('#4f46e5'),
  description: z.string().trim().max(250).optional().or(z.literal('')),
});

export const segmentFiltersSchema = z.object({
  leadStatuses: z.array(leadStatusEnum).optional(),
  tagIds: z.array(z.string().uuid()).optional(),
  cities: z.array(z.string().trim()).optional(),
  interestedServices: z.array(z.string().trim()).optional(),
  leadSources: z.array(z.string().trim()).optional(),
  assignedToId: z.string().uuid().optional().nullable(),
  whatsappConsent: consentStatusEnum.optional(),
  emailConsent: consentStatusEnum.optional(),
  search: z.string().trim().optional(),
});

export const createSegmentSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().or(z.literal('')),
  filters: segmentFiltersSchema,
  isDynamic: z.boolean().default(true),
});

export const bulkTagContactsSchema = z.object({
  contactIds: z.array(z.string().uuid()).min(1),
  tagIds: z.array(z.string().uuid()).min(1),
  mode: z.enum(['ADD', 'REMOVE']).default('ADD'),
});

export const bulkAssignContactsSchema = z.object({
  contactIds: z.array(z.string().uuid()).min(1),
  assignedToId: z.string().uuid().nullable(),
});

export const mergeContactsSchema = z.object({
  primaryContactId: z.string().uuid(),
  secondaryContactIds: z.array(z.string().uuid()).min(1),
});

export const addSuppressionSchema = z.object({
  channel: channelTypeEnum,
  identifier: z.string().trim().min(3).max(200),
  reason: z.enum(['UNSUBSCRIBED', 'HARD_BOUNCE', 'COMPLAINT', 'OPT_OUT', 'MANUAL']),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const createFollowUpSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  dueAt: z.string().min(1),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  assignedToId: z.string().uuid().optional().nullable(),
});

export const importPreviewSchema = z.object({
  columnMapping: z.record(z.string(), z.string()),
});

export const importConfirmSchema = z.object({
  columnMapping: z.record(z.string(), z.string()),
  duplicateStrategy: z.enum(['SKIP', 'CREATE_NEW']).default('SKIP'),
  defaultTagIds: z.array(z.string().uuid()).optional().default([]),
  whatsappConsent: consentStatusEnum.default('UNKNOWN'),
  emailConsent: consentStatusEnum.default('UNKNOWN'),
  consentSource: z.string().trim().max(120).default('CSV/XLSX Import'),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type TwoFactorCodeInput = z.infer<typeof twoFactorCodeSchema>;
export type UpdateGeneralSettingsInput = z.infer<typeof updateGeneralSettingsSchema>;
export type UpdateSendingLimitsInput = z.infer<typeof updateSendingLimitsSchema>;
export type UpdateSecuritySettingsInput = z.infer<typeof updateSecuritySettingsSchema>;
export type UpdateBackupSettingsInput = z.infer<typeof updateBackupSettingsSchema>;
export type CreateContactInput = z.infer<typeof createContactSchema>;
export type UpdateContactInput = z.infer<typeof updateContactSchema>;
export type CreateTagInput = z.infer<typeof createTagSchema>;
export type SegmentFiltersInput = z.infer<typeof segmentFiltersSchema>;
export type CreateSegmentInput = z.infer<typeof createSegmentSchema>;
export type BulkTagContactsInput = z.infer<typeof bulkTagContactsSchema>;
export type BulkAssignContactsInput = z.infer<typeof bulkAssignContactsSchema>;
export type MergeContactsInput = z.infer<typeof mergeContactsSchema>;
export type AddSuppressionInput = z.infer<typeof addSuppressionSchema>;
export type CreateFollowUpInput = z.infer<typeof createFollowUpSchema>;
export type ImportPreviewInput = z.infer<typeof importPreviewSchema>;
export type ImportConfirmInput = z.infer<typeof importConfirmSchema>;

// ============================================================================
// PHASE 3: WHATSAPP MARKETING VALIDATION SCHEMAS
// ============================================================================

export const upsertWhatsAppAccountSchema = z.object({
  name: z.string().trim().min(2).max(120),
  metaAppId: z.string().trim().max(100).optional().or(z.literal('')),
  metaAppSecret: z.string().trim().max(255).optional().or(z.literal('')),
  wabaId: z.string().trim().min(4, 'WhatsApp Business Account ID is required').max(100),
  phoneNumberId: z.string().trim().min(4, 'Phone Number ID is required').max(100),
  accessToken: z.string().trim().max(2000).optional().or(z.literal('')),
  graphApiVersion: z.string().trim().min(2).max(20).default('v21.0'),
  webhookVerifyToken: z.string().trim().max(200).optional().or(z.literal('')),
  isDefault: z.boolean().default(true),
});

export const createWhatsAppCampaignSchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  objective: z.string().trim().max(120).optional().or(z.literal('')),
  whatsappAccountId: z.string().uuid(),
  whatsappTemplateId: z.string().uuid(),
  segmentId: z.string().uuid().optional().nullable().or(z.literal('')),
  tagIds: z.array(z.string().uuid()).optional().default([]),
  filters: segmentFiltersSchema.optional().default({}),
  templateVariables: z.record(z.string(), z.string()).optional().default({}),
  dailyLimit: z.coerce.number().int().min(1).max(100000).optional().nullable(),
  sendingRatePerSec: z.coerce.number().int().min(1).max(80).default(20),
  scheduledFor: z.string().optional().nullable(),
  timezone: z.string().default('Asia/Kolkata'),
});

export const replyWhatsAppConversationSchema = z.object({
  mode: z.enum(['TEXT', 'TEMPLATE']).default('TEXT'),
  text: z.string().trim().max(4096).optional(),
  templateId: z.string().uuid().optional(),
  variables: z.record(z.string(), z.string()).optional().default({}),
});

export type UpsertWhatsAppAccountInput = z.infer<typeof upsertWhatsAppAccountSchema>;
export type CreateWhatsAppCampaignInput = z.infer<typeof createWhatsAppCampaignSchema>;
export type ReplyWhatsAppConversationInput = z.infer<typeof replyWhatsAppConversationSchema>;

// ============================================================================
// PHASE 4: EMAIL MARKETING & AMAZON SES VALIDATION SCHEMAS
// ============================================================================

export const upsertEmailAccountSchema = z.object({
  name: z.string().trim().min(2).max(120),
  awsRegion: z.string().trim().min(3).max(40).default('ap-south-1'),
  awsAccessKeyId: z.string().trim().max(128).optional().or(z.literal('')),
  awsSecretAccessKey: z.string().trim().max(256).optional().or(z.literal('')),
  senderEmail: z.string().trim().email('Valid verified sender email is required'),
  senderName: z.string().trim().min(2).max(120).default('Radhix Technologies'),
  replyToEmail: z.string().trim().email().optional().or(z.literal('')),
  configurationSet: z.string().trim().max(128).optional().or(z.literal('')),
  snsTopicArn: z.string().trim().max(256).optional().or(z.literal('')),
  isDefault: z.boolean().default(true),
});

export const upsertEmailTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60).default('MARKETING'),
  subject: z.string().trim().min(2).max(200),
  previewText: z.string().trim().max(250).optional().or(z.literal('')),
  builderJson: z.unknown().optional(),
  htmlContent: z.string().min(10, 'Email HTML content is required'),
  textContent: z.string().optional().or(z.literal('')),
});

export const createEmailCampaignSchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  emailAccountId: z.string().uuid(),
  emailTemplateId: z.string().uuid().optional().nullable().or(z.literal('')),
  subject: z.string().trim().min(2).max(200),
  previewText: z.string().trim().max(250).optional().or(z.literal('')),
  senderName: z.string().trim().min(2).max(120),
  senderEmail: z.string().trim().email(),
  htmlContent: z.string().min(10),
  textContent: z.string().optional().or(z.literal('')),
  segmentId: z.string().uuid().optional().nullable().or(z.literal('')),
  tagIds: z.array(z.string().uuid()).optional().default([]),
  filters: segmentFiltersSchema.optional().default({}),
  trackOpens: z.boolean().default(true),
  trackClicks: z.boolean().default(true),
  utmSource: z.string().trim().max(80).default('email'),
  utmMedium: z.string().trim().max(80).default('campaign'),
  utmCampaign: z.string().trim().max(120).optional().or(z.literal('')),
  dailyLimit: z.coerce.number().int().min(1).max(200000).optional().nullable(),
  sendingRatePerSec: z.coerce.number().int().min(1).max(100).default(14),
});

export type UpsertEmailAccountInput = z.infer<typeof upsertEmailAccountSchema>;
export type UpsertEmailTemplateInput = z.infer<typeof upsertEmailTemplateSchema>;
export type CreateEmailCampaignInput = z.infer<typeof createEmailCampaignSchema>;

// ============================================================================
// PHASE 5: UNIFIED CAMPAIGN MANAGER, APPROVALS & SCHEDULER SCHEMAS
// ============================================================================

export const requestApprovalSchema = z.object({
  requestNotes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const reviewApprovalSchema = z.object({
  reviewNotes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const scheduleCampaignSchema = z.object({
  campaignId: z.string().uuid(),
  scheduledFor: z.string().min(1, 'Schedule date & time is required'),
  timezone: z.string().trim().default('Asia/Kolkata'),
});

export const recordCampaignCostSchema = z.object({
  category: z.string().trim().min(2).max(60).default('MESSAGING'),
  description: z.string().trim().max(250).optional().or(z.literal('')),
  unitCount: z.coerce.number().int().min(0).default(0),
  unitCostInr: z.coerce.number().min(0).default(0),
  totalInr: z.coerce.number().min(0),
});

export type RequestApprovalInput = z.infer<typeof requestApprovalSchema>;
export type ReviewApprovalInput = z.infer<typeof reviewApprovalSchema>;
export type ScheduleCampaignInput = z.infer<typeof scheduleCampaignSchema>;
export type RecordCampaignCostInput = z.infer<typeof recordCampaignCostSchema>;

// ============================================================================
// PHASE 6: AUTOMATION ENGINE & TEAM MANAGEMENT SCHEMAS
// ============================================================================

export const automationTriggerEnum = z.enum([
  'NEW_CONTACT',
  'CONTACT_TAG_ADDED',
  'LEAD_STATUS_CHANGED',
  'CAMPAIGN_REPLY_RECEIVED',
  'FOLLOW_UP_DATE_REACHED',
]);

export const automationConditionSchema = z.object({
  tagId: z.string().uuid().optional().or(z.literal('')),
  leadStatus: leadStatusEnum.optional().or(z.literal('')),
  whatsappConsent: consentStatusEnum.optional().or(z.literal('')),
  emailConsent: consentStatusEnum.optional().or(z.literal('')),
  assignedToId: z.string().uuid().optional().or(z.literal('')),
  channelRequired: channelTypeEnum.optional().or(z.literal('')),
});

export const automationActionSchema = z.object({
  type: z.enum([
    'CREATE_FOLLOW_UP_TASK',
    'ASSIGN_EMPLOYEE',
    'SEND_INTERNAL_NOTIFICATION',
    'SEND_ELIGIBLE_EMAIL',
    'SEND_APPROVED_WHATSAPP_TEMPLATE',
  ]),
  title: z.string().trim().max(150).optional(),
  message: z.string().trim().max(500).optional(),
  dueOffsetHours: z.coerce.number().int().min(1).max(720).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  assignedToId: z.string().uuid().optional(),
  emailTemplateId: z.string().uuid().optional(),
  whatsappTemplateId: z.string().uuid().optional(),
});

export const createAutomationRuleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  trigger: automationTriggerEnum,
  conditions: automationConditionSchema.default({}),
  actions: z.array(automationActionSchema).min(1, 'Add at least one automation action'),
  isEnabled: z.boolean().default(true),
});

export const createEmployeeSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .regex(/[A-Z]/, 'Must contain uppercase letter')
    .regex(/[a-z]/, 'Must contain lowercase letter')
    .regex(/\d/, 'Must contain number')
    .regex(/[^A-Za-z0-9]/, 'Must contain special character'),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  jobTitle: z.string().trim().max(100).optional().or(z.literal('')),
  roleId: z.string().uuid(),
});

export const updateEmployeeSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  jobTitle: z.string().trim().max(100).optional().or(z.literal('')),
  roleId: z.string().uuid().optional(),
});

export type CreateAutomationRuleInput = z.infer<typeof createAutomationRuleSchema>;
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
