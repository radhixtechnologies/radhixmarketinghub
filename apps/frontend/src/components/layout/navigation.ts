import {
  BarChart3,
  Bell,
  Blocks,
  LayoutDashboard,
  Mail,
  Megaphone,
  MessageSquare,
  Plug,
  Settings,
  Users,
  UserCheck,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import {
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';

export interface NavSubItem {
  label: string;
  path: string;
  permission?: string;
}

export interface NavGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  path: string;
  permission?: string;
  children?: NavSubItem[];
}

export const SIDEBAR_NAVIGATION: NavGroup[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    path: '/',
    permission: buildPermissionKey(PermissionResource.DASHBOARD, PermissionAction.VIEW),
  },
  {
    id: 'contacts',
    label: 'Contacts',
    icon: Users,
    path: '/contacts',
    permission: buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.VIEW),
    children: [
      { label: 'All Contacts', path: '/contacts' },
      { label: 'Add Contact', path: '/contacts/new', permission: buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.CREATE) },
      { label: 'Import Contacts', path: '/contacts/import', permission: buildPermissionKey(PermissionResource.CONTACTS, PermissionAction.IMPORT) },
      { label: 'Segments', path: '/contacts/segments' },
      { label: 'Tags', path: '/contacts/tags' },
      { label: 'Suppression List', path: '/contacts/suppression' },
    ],
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp Marketing',
    icon: MessageSquare,
    path: '/whatsapp',
    permission: buildPermissionKey(PermissionResource.WHATSAPP, PermissionAction.VIEW),
    children: [
      { label: 'Overview', path: '/whatsapp' },
      { label: 'API Accounts', path: '/whatsapp/accounts' },
      { label: 'Templates', path: '/whatsapp/templates' },
      { label: 'Campaigns', path: '/whatsapp/campaigns' },
      { label: 'Create Campaign', path: '/whatsapp/campaigns/new', permission: buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.CREATE) },
      { label: 'WhatsApp Inbox', path: '/whatsapp/inbox' },
      { label: 'Message Logs', path: '/whatsapp/logs' },
    ],
  },
  {
    id: 'email',
    label: 'Email Marketing',
    icon: Mail,
    path: '/email',
    permission: buildPermissionKey(PermissionResource.EMAIL, PermissionAction.VIEW),
    children: [
      { label: 'Overview', path: '/email' },
      { label: 'SES Configuration', path: '/email/ses' },
      { label: 'Email Templates', path: '/email/templates' },
      { label: 'Email Builder', path: '/email/builder' },
      { label: 'Campaigns', path: '/email/campaigns' },
      { label: 'Create Campaign', path: '/email/campaigns/new', permission: buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.CREATE) },
      { label: 'Email Logs', path: '/email/logs' },
    ],
  },
  {
    id: 'campaigns',
    label: 'Campaign Manager',
    icon: Megaphone,
    path: '/campaigns',
    permission: buildPermissionKey(PermissionResource.CAMPAIGNS, PermissionAction.VIEW),
    children: [
      { label: 'All Campaigns', path: '/campaigns' },
      { label: 'Scheduled Campaigns', path: '/campaigns/scheduled' },
      { label: 'Pending Approvals', path: '/campaigns/approvals' },
      { label: 'Campaign History', path: '/campaigns/history' },
    ],
  },
  {
    id: 'automation',
    label: 'Automation',
    icon: Workflow,
    path: '/automation',
    permission: buildPermissionKey(PermissionResource.AUTOMATION, PermissionAction.VIEW),
    children: [
      { label: 'Automation Rules', path: '/automation' },
      { label: 'Follow-up Workflows', path: '/automation/workflows' },
      { label: 'Execution Logs', path: '/automation/logs' },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: BarChart3,
    path: '/analytics',
    permission: buildPermissionKey(PermissionResource.ANALYTICS, PermissionAction.VIEW),
    children: [
      { label: 'Campaign Analytics', path: '/analytics' },
      { label: 'WhatsApp Analytics', path: '/analytics/whatsapp' },
      { label: 'Email Analytics', path: '/analytics/email' },
      { label: 'Employee Performance', path: '/analytics/team' },
      { label: 'Expense Reports', path: '/analytics/expenses' },
    ],
  },
  {
    id: 'team',
    label: 'Team Management',
    icon: UserCheck,
    path: '/team',
    permission: buildPermissionKey(PermissionResource.TEAM, PermissionAction.VIEW),
    children: [
      { label: 'Employees', path: '/team' },
      { label: 'Roles & Permissions', path: '/team/roles' },
      { label: 'Activity Logs', path: '/team/activity' },
    ],
  },
  {
    id: 'integrations',
    label: 'Integrations',
    icon: Plug,
    path: '/integrations/whatsapp',
    permission: buildPermissionKey(PermissionResource.INTEGRATIONS, PermissionAction.VIEW),
    children: [
      { label: 'Meta WhatsApp', path: '/integrations/whatsapp' },
      { label: 'Amazon SES', path: '/integrations/ses' },
      { label: 'Webhooks', path: '/integrations/webhooks' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    path: '/settings',
    permission: buildPermissionKey(PermissionResource.SETTINGS, PermissionAction.VIEW),
    children: [
      { label: 'General Settings', path: '/settings' },
      { label: 'Sending Limits', path: '/settings/limits' },
      { label: 'Security', path: '/settings/security' },
      { label: 'Notifications', path: '/settings/notifications' },
      { label: 'Backup Settings', path: '/settings/backup' },
    ],
  },
];
