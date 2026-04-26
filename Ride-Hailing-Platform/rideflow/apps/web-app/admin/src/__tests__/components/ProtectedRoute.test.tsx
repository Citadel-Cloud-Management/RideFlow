import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from '../../App';
import { useAuthStore } from '../../store/authStore';

vi.mock('../../store/authStore', () => ({
  useAuthStore: vi.fn(),
}));

vi.mock('../../components/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="dashboard-layout">{children}</div>
  ),
}));

vi.mock('../../pages/LoginPage', () => ({
  LoginPage: () => <div>Login Page</div>,
}));

vi.mock('../../pages/ForgotPasswordPage', () => ({
  ForgotPasswordPage: () => <div>Forgot Password</div>,
}));

vi.mock('../../pages/DashboardPage', () => ({
  DashboardPage: () => <div>Dashboard Content</div>,
}));

vi.mock('../../pages/UsersPage', () => ({
  UsersPage: () => <div>Users Page</div>,
}));

vi.mock('../../pages/DriversPage', () => ({
  DriversPage: () => <div>Drivers Page</div>,
}));

vi.mock('../../pages/RidesPage', () => ({
  RidesPage: () => <div>Rides Page</div>,
}));

vi.mock('../../pages/PaymentsPage', () => ({
  PaymentsPage: () => <div>Payments Page</div>,
}));

vi.mock('../../pages/PromosPage', () => ({
  PromosPage: () => <div>Promos Page</div>,
}));

vi.mock('../../pages/SettingsPage', () => ({
  SettingsPage: () => <div>Settings Page</div>,
}));

vi.mock('../../pages/ReportsPage', () => ({
  ReportsPage: () => <div>Reports Page</div>,
}));

describe('ProtectedRoute - Admin', () => {
  it('shows loading state when authentication is being checked', () => {
    (useAuthStore as any).mockReturnValue({
      isAuthenticated: false,
      isLoading: true,
    });

    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>
    );

    expect(screen.getByRole('status', { hidden: true })).toBeInTheDocument();
  });

  it('redirects to login when admin is not authenticated', () => {
    (useAuthStore as any).mockReturnValue({
      isAuthenticated: false,
      isLoading: false,
    });

    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>
    );

    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  it('renders dashboard layout when admin is authenticated', () => {
    (useAuthStore as any).mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
    });

    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>
    );

    expect(screen.getByTestId('dashboard-layout')).toBeInTheDocument();
    expect(screen.getByText('Dashboard Content')).toBeInTheDocument();
  });
});
