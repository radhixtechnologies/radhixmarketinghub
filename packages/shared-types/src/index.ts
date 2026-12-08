export enum RoleCode {
  SUPER_ADMIN = 'SUPER_ADMIN',
  MARKETING_MANAGER = 'MARKETING_MANAGER',
  MARKETING_EXECUTIVE = 'MARKETING_EXECUTIVE',
  SALES_EXECUTIVE = 'SALES_EXECUTIVE',
}

export enum PermissionAction {
  VIEW = 'VIEW',
  CREATE = 'CREATE',
  EDIT = 'EDIT',
  DELETE = 'DELETE',
  IMPORT = 'IMPORT',
  EXPORT = 'EXPORT',
  APPROVE = 'APPROVE',
  SEND = 'SEND',
  MANAGE_API = 'MANAGE_API',
  MANAGE_USERS = 'MANAGE_USERS',
}

export enum PermissionResource {
  DASHBOARD = 'dashboard',
  CONTACTS = 'contacts',
  SEGMENTS = 'segments',
  TAGS = 'tags',
  SUPPRESSION = 'suppression',
  WHATSAPP = 'whatsapp',
  EMAIL = 'email',
  CAMPAIGNS = 'campaigns',
  APPROVALS = 'approvals',
  AUTOMATION = 'automation',
  ANALYTICS = 'analytics',
  TEAM = 'team',
  INTEGRATIONS = 'integrations',
  SETTINGS = 'settings',
  AUDIT = 'audit',
}

export type PermissionKey = `${PermissionResource}:${PermissionAction}`;

export function buildPermissionKey(
  resource: PermissionResource,
  action: PermissionAction,
): PermissionKey {
  return `${resource}:${action}`;
}

export enum ChannelType {
  WHATSAPP = 'WHATSAPP',
  EMAIL = 'EMAIL',
}

export enum CampaignStatus {
  DRAFT = 'DRAFT',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  APPROVED = 'APPROVED',
  SCHEDULED = 'SCHEDULED',
  PROCESSING = 'PROCESSING',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  FAILED = 'FAILED',
}

export enum RecipientStatus {
  PENDING = 'PENDING',
  QUEUED = 'QUEUED',
  SUBMITTED = 'SUBMITTED',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  READ = 'READ',
  FAILED = 'FAILED',
  BOUNCED = 'BOUNCED',
  COMPLAINED = 'COMPLAINED',
  UNSUBSCRIBED = 'UNSUBSCRIBED',
  REPLIED = 'REPLIED',
  SKIPPED = 'SKIPPED',
}

export enum ConsentStatus {
  OPTED_IN = 'OPTED_IN',
  OPTED_OUT = 'OPTED_OUT',
  UNKNOWN = 'UNKNOWN',
}

export enum LeadStatus {
  NEW = 'NEW',
  CONTACTED = 'CONTACTED',
  QUALIFIED = 'QUALIFIED',
  PROPOSAL_SENT = 'PROPOSAL_SENT',
  FOLLOW_UP = 'FOLLOW_UP',
  CONVERTED = 'CONVERTED',
  LOST = 'LOST',
}

export enum QueueName {
  WHATSAPP_CAMPAIGNS = 'whatsapp-campaigns',
  EMAIL_CAMPAIGNS = 'email-campaigns',
  WEBHOOK_EVENTS = 'webhook-events',
  SCHEDULED_CAMPAIGNS = 'scheduled-campaigns',
  CONTACT_IMPORTS = 'contact-imports',
  REPORTS = 'reports',
  NOTIFICATIONS = 'notifications',
}

export enum NotificationType {
  CAMPAIGN_APPROVAL_REQUIRED = 'CAMPAIGN_APPROVAL_REQUIRED',
  CAMPAIGN_APPROVED = 'CAMPAIGN_APPROVED',
  CAMPAIGN_REJECTED = 'CAMPAIGN_REJECTED',
  CAMPAIGN_COMPLETED = 'CAMPAIGN_COMPLETED',
  CAMPAIGN_FAILED = 'CAMPAIGN_FAILED',
  NEW_WHATSAPP_REPLY = 'NEW_WHATSAPP_REPLY',
  NEW_LEAD_ENQUIRY = 'NEW_LEAD_ENQUIRY',
  API_DISCONNECTED = 'API_DISCONNECTED',
  SES_QUOTA_WARNING = 'SES_QUOTA_WARNING',
  WEBHOOK_FAILURE = 'WEBHOOK_FAILURE',
  QUEUE_FAILURE = 'QUEUE_FAILURE',
  IMPORT_COMPLETED = 'IMPORT_COMPLETED',
}

export const SocketEvents = {
  NOTIFICATION_NEW: 'notification:new',
  NOTIFICATION_READ: 'notification:read',
  WHATSAPP_MESSAGE_NEW: 'whatsapp:message:new',
  WHATSAPP_MESSAGE_STATUS: 'whatsapp:message:status',
  WHATSAPP_CONVERSATION_UPDATED: 'whatsapp:conversation:updated',
  CAMPAIGN_PROGRESS: 'campaign:progress',
} as const;

export const TEMPLATE_DYNAMIC_VARIABLES = [
  'first_name',
  'last_name',
  'company_name',
  'email',
  'phone',
  'city',
  'service',
] as const;

export interface PaginatedMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginatedMeta;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  timestamp: string;
  path: string;
}

export interface AuthenticatedUserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  jobTitle?: string | null;
  avatarUrl?: string | null;
  isActive: boolean;
  twoFactorEnabled: boolean;
  role: {
    id: string;
    code: RoleCode;
    name: string;
  };
  permissions: string[];
  lastLoginAt?: string | null;
}

export const ROLE_PERMISSION_DEFAULTS: Record<RoleCode, PermissionKey[]> = {
  [RoleCode.SUPER_ADMIN]: Object.values(PermissionResource).flatMap((resource) =>
    Object.values(PermissionAction).map((action) => buildPermissionKey(resource, action)),
  ),
  [RoleCode.MARKETING_MANAGER]: [
    buildPermissionKey(PermissionResource.DASHBOARD, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.DELETE),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.IMPORT),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EXPORT),
    buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.DELETE),
    buildPermissionKey(PermissionResource.TAGS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.TAGS, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.TAGS, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.SUPPRESSION, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.SUPPRESSION, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.SUPPRESSION, PermissionAction.EXPORT),
    buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.EMAIL, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.EMAIL, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.APPROVALS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.APPROVALS, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.ANALYTICS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.ANALYTICS, PermissionAction.EXPORT),
    buildPermissionKey(PermissionResource.TEAM, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.SETTINGS, PermissionAction.VIEW),
  ],
  [RoleCode.MARKETING_EXECUTIVE]: [
    buildPermissionKey(PermissionResource.DASHBOARD, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.IMPORT),
    buildPermissionKey(PermissionResource.SEGMENTS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.TAGS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.SUPPRESSION, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.EMAIL, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.APPROVALS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.APPROVALS, PermissionAction.CREATE),
    buildPermissionKey(PermissionResource.ANALYTICS, PermissionAction.VIEW),
  ],
  [RoleCode.SALES_EXECUTIVE]: [
    buildPermissionKey(PermissionResource.DASHBOARD, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.EDIT),
    buildPermissionKey(PermissionResource.TAGS, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW),
    buildPermissionKey(PermissionResource.ANALYTICS, PermissionAction.VIEW),
  ],
};
