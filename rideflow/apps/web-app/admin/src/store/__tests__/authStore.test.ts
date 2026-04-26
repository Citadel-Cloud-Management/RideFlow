import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAuthStore } from '../authStore';
import { act } from '@testing-library/react';

// Mock the API
vi.mock('../../services/api', () => ({
  api: {
    post: vi.fn(),
    get: vi.fn(),
    put: vi.fn(),
    defaults: {
      headers: {
        common: {},
      },
    },
  },
}));

import { api } from '../../services/api';

describe('authStore - Admin', () => {
  beforeEach(() => {
    localStorage.clear();
    
    act(() => {
      useAuthStore.setState({
        admin: null,
        token: null,
        isAuthenticated: false,
        isLoading: false,
      });
    });

    vi.clearAllMocks();
  });

  describe('login', () => {
    it('successfully logs in an admin user', async () => {
      const mockAdminData = {
        user: {
          id: '1',
          email: 'admin@example.com',
          firstName: 'Admin',
          lastName: 'User',
          role: 'admin',
          profilePhotoUrl: 'https://example.com/avatar.jpg',
        },
        accessToken: 'mock-access-token',
      };

      (api.post as any).mockResolvedValueOnce({
        data: { data: mockAdminData },
      });

      await act(async () => {
        await useAuthStore.getState().login('admin@example.com', 'password123');
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.admin?.email).toBe('admin@example.com');
      expect(state.admin?.role).toBe('admin');
      expect(state.token).toBe('mock-access-token');
    });

    it('successfully logs in a super admin user', async () => {
      const mockSuperAdminData = {
        user: {
          id: '1',
          email: 'superadmin@example.com',
          firstName: 'Super',
          lastName: 'Admin',
          role: 'super_admin',
        },
        accessToken: 'mock-access-token',
      };

      (api.post as any).mockResolvedValueOnce({
        data: { data: mockSuperAdminData },
      });

      await act(async () => {
        await useAuthStore.getState().login('superadmin@example.com', 'password123');
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.admin?.role).toBe('super_admin');
    });

    it('rejects login for non-admin users', async () => {
      const mockUserData = {
        user: {
          id: '1',
          email: 'rider@example.com',
          firstName: 'Regular',
          lastName: 'User',
          role: 'rider',
        },
        accessToken: 'mock-access-token',
      };

      (api.post as any).mockResolvedValueOnce({
        data: { data: mockUserData },
      });

      await expect(
        act(async () => {
          await useAuthStore.getState().login('rider@example.com', 'password123');
        })
      ).rejects.toThrow('Access denied. Admin privileges required.');
    });
  });

  describe('logout', () => {
    it('clears admin data and tokens on logout', () => {
      act(() => {
        useAuthStore.setState({
          admin: {
            id: '1',
            email: 'admin@example.com',
            firstName: 'Admin',
            lastName: 'User',
            role: 'admin',
          },
          token: 'test-token',
          isAuthenticated: true,
        });
      });

      act(() => {
        useAuthStore.getState().logout();
      });

      const state = useAuthStore.getState();
      expect(state.admin).toBeNull();
      expect(state.token).toBeNull();
      expect(state.isAuthenticated).toBe(false);
    });

    it('removes authorization header on logout', () => {
      api.defaults.headers.common['Authorization'] = 'Bearer test-token';

      act(() => {
        useAuthStore.setState({
          admin: {
            id: '1',
            email: 'admin@example.com',
            firstName: 'Admin',
            lastName: 'User',
            role: 'admin',
          },
          token: 'test-token',
          isAuthenticated: true,
        });
      });

      act(() => {
        useAuthStore.getState().logout();
      });

      expect(api.defaults.headers.common['Authorization']).toBeUndefined();
    });
  });

  describe('checkAuth', () => {
    it('validates stored token and retrieves admin data', async () => {
      act(() => {
        useAuthStore.setState({
          token: 'valid-token',
        });
      });

      const mockAdminData = {
        id: '1',
        email: 'admin@example.com',
        firstName: 'Admin',
        lastName: 'User',
        role: 'admin',
      };

      (api.get as any).mockResolvedValueOnce({
        data: { data: mockAdminData },
      });

      await act(async () => {
        await useAuthStore.getState().checkAuth();
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.admin?.email).toBe('admin@example.com');
      expect(state.isLoading).toBe(false);
    });

    it('clears invalid tokens and sets loading to false', async () => {
      act(() => {
        useAuthStore.setState({
          token: 'invalid-token',
        });
      });

      (api.get as any).mockRejectedValueOnce(new Error('Unauthorized'));

      await act(async () => {
        await useAuthStore.getState().checkAuth();
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.admin).toBeNull();
      expect(state.token).toBeNull();
      expect(state.isLoading).toBe(false);
    });

    it('sets loading to false when no token exists', async () => {
      act(() => {
        useAuthStore.setState({
          token: null,
          isLoading: true,
        });
      });

      await act(async () => {
        await useAuthStore.getState().checkAuth();
      });

      const state = useAuthStore.getState();
      expect(state.isLoading).toBe(false);
    });
  });
});
