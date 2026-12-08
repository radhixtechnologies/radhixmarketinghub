import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LoginPage } from '../src/pages/auth/LoginPage';
import { ProtectedRoute } from '../src/routes/ProtectedRoute';
import { useAuthStore } from '../src/stores/authStore';
import { RoleCode } from '@radhix/shared-types';

describe('Phase 1 Frontend Auth & Route Protection', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null, initialized: true, isLoading: false });
  });

  it('renders Radhix Marketing Hub login page and validates form fields', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Radhix Marketing Hub')).toBeInTheDocument();
    expect(screen.getByText(/The Next Technology Frontier/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(
      await screen.findByText(/Please enter a valid work email address/i),
    ).toBeInTheDocument();
  });

  it('redirects unauthenticated users from protected routes and enforces permissions', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route path="/login" element={<div>Login Screen</div>} />
          <Route element={<ProtectedRoute requiredPermission="settings:VIEW" />}>
            <Route path="/settings" element={<div>Settings Page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Login Screen')).toBeInTheDocument();
    unmount();

    useAuthStore.setState({
      user: {
        id: 'u1',
        email: 'sales@radhix.com',
        firstName: 'Sales',
        lastName: 'Rep',
        isActive: true,
        twoFactorEnabled: false,
        role: { id: 'r4', code: RoleCode.SALES_EXECUTIVE, name: 'Sales Executive' },
        permissions: ['dashboard:VIEW'],
      },
      initialized: true,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route path="/login" element={<div>Login Screen</div>} />
          <Route element={<ProtectedRoute requiredPermission="settings:VIEW" />}>
            <Route path="/settings" element={<div>Settings Page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('Access Restricted')).toBeInTheDocument();
  });
});
