import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { RoleCode } from '@radhix/shared-types';
import { ContactsListPage } from '../src/pages/contacts/ContactsListPage';
import { ContactsImportPage } from '../src/pages/contacts/ContactsImportPage';
import { EmailBuilderPage } from '../src/pages/email/EmailBuilderPage';
import { WhatsAppCreateCampaignPage } from '../src/pages/whatsapp/WhatsAppCreateCampaignPage';
import { useAuthStore } from '../src/stores/authStore';
import { apiClient } from '../src/api/client';

vi.mock('../src/api/client', () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({ data: { data: [], meta: { page: 1, total: 0, totalPages: 1 } } }),
    post: vi.fn().mockResolvedValue({ data: { data: {} } }),
    patch: vi.fn().mockResolvedValue({ data: { data: {} } }),
    delete: vi.fn().mockResolvedValue({ data: { data: {} } }),
  },
  getApiErrorMessage: () => 'Error',
}));

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CRM, Import, Email Builder & Campaign Creation UI', () => {
  it('renders Contact CRM with search & filters and queries backend cleanly', async () => {
    useAuthStore.setState({
      user: {
        id: 'u1',
        email: 'admin@radhix.com',
        firstName: 'Radhix',
        lastName: 'Admin',
        isActive: true,
        twoFactorEnabled: false,
        role: { id: 'r1', code: RoleCode.SUPER_ADMIN, name: 'Super Admin' },
        permissions: ['contacts:VIEW', 'contacts:CREATE'],
      },
      initialized: true,
      isLoading: false,
    });

    const user = userEvent.setup();
    renderWithProviders(<ContactsListPage />);

    expect(screen.getByText('Contact CRM')).toBeInTheDocument();
    const searchInput = screen.getByPlaceholderText(/Search name, company/i);
    await user.type(searchInput, 'Delhi');
    expect(apiClient.get).toHaveBeenCalled();
  });

  it('renders Contact Import workflow and Visual Email Builder preview tabs', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ContactsImportPage />);
    expect(screen.getByText(/Import Contacts \(CSV \/ XLSX\)/i)).toBeInTheDocument();

    renderWithProviders(<EmailBuilderPage />);
    expect(screen.getByText('Visual Email Builder')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Desktop/i }));
    expect(screen.getByTitle('Email Live Preview')).toBeInTheDocument();
  });

  it('renders WhatsApp Campaign Creation form and eligibility preview panel', () => {
    renderWithProviders(<WhatsAppCreateCampaignPage />);
    expect(screen.getByText('Create WhatsApp Campaign')).toBeInTheDocument();
    expect(screen.getByText('Pre-Send Eligibility Breakdown')).toBeInTheDocument();
  });
});
