import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import {
  AuthenticatedUserProfile,
  PermissionAction,
  PermissionResource,
  buildPermissionKey,
} from '@radhix/shared-types';
import { apiClient } from '@/api/client';
import { AppLayout } from '@/layouts/AppLayout';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { AnalyticsPage } from '@/pages/analytics/AnalyticsPage';
import { AutomationLogsPage } from '@/pages/automation/AutomationLogsPage';
import { AutomationRulesPage } from '@/pages/automation/AutomationRulesPage';
import { FollowUpWorkflowsPage } from '@/pages/automation/FollowUpWorkflowsPage';
import { CampaignApprovalsPage } from '@/pages/campaigns/CampaignApprovalsPage';
import { CampaignDetailPage } from '@/pages/campaigns/CampaignDetailPage';
import { CampaignsManagerPage } from '@/pages/campaigns/CampaignsManagerPage';
import { ScheduledCampaignsPage } from '@/pages/campaigns/ScheduledCampaignsPage';
import { TeamEmployeesPage } from '@/pages/team/TeamEmployeesPage';
import { ContactDetailPage } from '@/pages/contacts/ContactDetailPage';
import { ContactFormPage } from '@/pages/contacts/ContactFormPage';
import { ContactsImportPage } from '@/pages/contacts/ContactsImportPage';
import { ContactsListPage } from '@/pages/contacts/ContactsListPage';
import { SegmentsPage } from '@/pages/contacts/SegmentsPage';
import { SuppressionListPage } from '@/pages/contacts/SuppressionListPage';
import { TagsPage } from '@/pages/contacts/TagsPage';
import { DashboardPage } from '@/pages/dashboard/DashboardPage';
import { EmailBuilderPage } from '@/pages/email/EmailBuilderPage';
import { EmailCampaignsPage } from '@/pages/email/EmailCampaignsPage';
import { EmailCreateCampaignPage } from '@/pages/email/EmailCreateCampaignPage';
import { EmailLogsPage } from '@/pages/email/EmailLogsPage';
import { EmailOverviewPage } from '@/pages/email/EmailOverviewPage';
import { EmailSesConfigPage } from '@/pages/email/EmailSesConfigPage';
import { EmailTemplatesPage } from '@/pages/email/EmailTemplatesPage';
import { ProfileSecurityPage } from '@/pages/profile/ProfileSecurityPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';
import { ActivityLogsPage } from '@/pages/team/ActivityLogsPage';
import { RolesPermissionsPage } from '@/pages/team/RolesPermissionsPage';
import { WebhooksPage } from '@/pages/integrations/WebhooksPage';
import { WhatsAppAccountsPage } from '@/pages/whatsapp/WhatsAppAccountsPage';
import { WhatsAppCampaignsPage } from '@/pages/whatsapp/WhatsAppCampaignsPage';
import { WhatsAppCreateCampaignPage } from '@/pages/whatsapp/WhatsAppCreateCampaignPage';
import { WhatsAppInboxPage } from '@/pages/whatsapp/WhatsAppInboxPage';
import { WhatsAppLogsPage } from '@/pages/whatsapp/WhatsAppLogsPage';
import { WhatsAppOverviewPage } from '@/pages/whatsapp/WhatsAppOverviewPage';
import { WhatsAppTemplatesPage } from '@/pages/whatsapp/WhatsAppTemplatesPage';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
});

function AuthBootstrap({ children }: { children: React.ReactNode }) {
  const setUser = useAuthStore((s) => s.setUser);
  const setInitialized = useAuthStore((s) => s.setInitialized);
  const theme = useUiStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await apiClient.get('/auth/csrf').catch(() => undefined);
        const res = await apiClient.get<{ data: { user: AuthenticatedUserProfile } }>('/auth/me');
        if (active) setUser(res.data.data.user);
      } catch {
        if (active) setInitialized(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [setUser, setInitialized]);

  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthBootstrap>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/profile" element={<ProfileSecurityPage />} />

                {/* Phase 2: Contact CRM routes */}
                <Route path="/contacts" element={<ContactsListPage />} />
                <Route path="/contacts/new" element={<ContactFormPage />} />
                <Route path="/contacts/:id/edit" element={<ContactFormPage />} />
                <Route path="/contacts/import" element={<ContactsImportPage />} />
                <Route path="/contacts/segments" element={<SegmentsPage />} />
                <Route path="/contacts/tags" element={<TagsPage />} />
                <Route path="/contacts/suppression" element={<SuppressionListPage />} />
                <Route path="/contacts/:id" element={<ContactDetailPage />} />

                {/* Phase 3: WhatsApp Marketing routes */}
                <Route path="/whatsapp" element={<WhatsAppOverviewPage />} />
                <Route path="/whatsapp/accounts" element={<WhatsAppAccountsPage />} />
                <Route path="/whatsapp/templates" element={<WhatsAppTemplatesPage />} />
                <Route path="/whatsapp/campaigns" element={<WhatsAppCampaignsPage />} />
                <Route path="/whatsapp/campaigns/new" element={<WhatsAppCreateCampaignPage />} />
                <Route path="/whatsapp/inbox" element={<WhatsAppInboxPage />} />
                <Route path="/whatsapp/logs" element={<WhatsAppLogsPage />} />

                {/* Phase 4: Email Marketing routes */}
                <Route path="/email" element={<EmailOverviewPage />} />
                <Route path="/email/ses" element={<EmailSesConfigPage />} />
                <Route path="/email/templates" element={<EmailTemplatesPage />} />
                <Route path="/email/builder" element={<EmailBuilderPage />} />
                <Route path="/email/builder/:templateId" element={<EmailBuilderPage />} />
                <Route path="/email/campaigns" element={<EmailCampaignsPage />} />
                <Route path="/email/campaigns/new" element={<EmailCreateCampaignPage />} />
                <Route path="/email/logs" element={<EmailLogsPage />} />

                {/* Phase 5: Unified Campaign Manager */}
                <Route path="/campaigns" element={<CampaignsManagerPage />} />
                <Route path="/campaigns/scheduled" element={<ScheduledCampaignsPage />} />
                <Route path="/campaigns/approvals" element={<CampaignApprovalsPage />} />
                <Route path="/campaigns/history" element={<CampaignsManagerPage />} />
                <Route path="/campaigns/:id" element={<CampaignDetailPage />} />

                {/* Phase 6: Automation */}
                <Route path="/automation" element={<AutomationRulesPage />} />
                <Route path="/automation/workflows" element={<FollowUpWorkflowsPage />} />
                <Route path="/automation/logs" element={<AutomationLogsPage />} />

                {/* Phase 7: Analytics */}
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/analytics/whatsapp" element={<AnalyticsPage />} />
                <Route path="/analytics/email" element={<AnalyticsPage />} />
                <Route path="/analytics/team" element={<AnalyticsPage />} />
                <Route path="/analytics/expenses" element={<AnalyticsPage />} />

                {/* Team Management */}
                <Route
                  element={
                    <ProtectedRoute
                      requiredPermission={buildPermissionKey(
                        PermissionResource.TEAM,
                        PermissionAction.VIEW,
                      )}
                    />
                  }
                >
                  <Route path="/team" element={<TeamEmployeesPage />} />
                  <Route path="/team/roles" element={<RolesPermissionsPage />} />
                  <Route path="/team/activity" element={<ActivityLogsPage />} />
                </Route>

                {/* Integrations */}
                <Route path="/integrations/whatsapp" element={<WhatsAppAccountsPage />} />
                <Route path="/integrations/ses" element={<EmailSesConfigPage />} />
                <Route path="/integrations/webhooks" element={<WebhooksPage />} />

                {/* Settings */}
                <Route
                  element={
                    <ProtectedRoute
                      requiredPermission={buildPermissionKey(
                        PermissionResource.SETTINGS,
                        PermissionAction.VIEW,
                      )}
                    />
                  }
                >
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/settings/limits" element={<SettingsPage />} />
                  <Route path="/settings/security" element={<SettingsPage />} />
                  <Route path="/settings/notifications" element={<SettingsPage />} />
                  <Route path="/settings/backup" element={<SettingsPage />} />
                </Route>
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toaster position="top-right" richColors closeButton />
        </AuthBootstrap>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
