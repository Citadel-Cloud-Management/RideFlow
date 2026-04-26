import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAuthStore } from '../authStore';
import { act } from '@testing-library/react';

// Mock the API
vi.mock('../../services/api', () => ({
  api: {
    post: vi.fn(),
    get: vi.fn(),
    put: vi.fn(),
  },
}));

import { api } from '../../services/api';

describe('authStore', () => {
  beforeEach(() => {
    // Clear localStorage before each test
    localStorage.clear();
    
    // Reset the store state
    act(() => {
      useAuthStore.setState({
        user: null,
        token: null,
        refreshToken: null,
        isAuthenticated: false,
        isLoading: false,
      });
    });

    vi.clearAllMocks();
  });

  describe('login', () => {
    it('successfully logs in a rider with email and password', async () => {
      const mockUserData = {
        user: {
          id: '1',
          email: 'rider@example.com',
          firstName: 'John',
          lastName: 'Doe',
          role: 'rider',
          isEmailVerified: true,
          isPhoneVerified: true,
        },
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      };

      (api.post as any).mockResolvedValueOnce({
        data: { data: mockUserData },
      });

      await act(async () => {
        await useAuthStore.getState().login('rider@example.com', 'password123');
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.user?.email).toBe('rider@example.com');
      expect(state.token).toBe('mock-access-token');
      expect(localStorage.getItem('rider-token')).toBe('mock-access-token');
    });

    it('rejects login for non-rider users', async () => {
      const mockUserData = {
        user: {
          id: '1',
          email: 'driver@example.com',
          firstName: 'Jane',
          lastName: 'Smith',
          role: 'driver',
          isEmailVerified: true,
          isPhoneVerified: true,
        },
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      };

      (api.post as any).mockResolvedValueOnce({
        data: { data: mockUserData },
      });

      await expect(
        act(async () => {
          await useAuthStore.getState().login('driver@example.com', 'password123');
        })
      ).rejects.toThrow('This app is for riders only');
    });
  });

  describe('logout', () => {
    it('clears user data and tokens on logout', () => {
      // Set initial authenticated state
      act(() => {
        useAuthStore.setState({
          user: {
            id: '1',
            email: 'test@example.com',
            firstName: 'Test',
            lastName: 'User',
            role: 'rider',
            isEmailVerified: true,
            isPhoneVerified: true,
          },
          token: 'test-token',
          refreshToken: 'test-refresh-token',
          isAuthenticated: true,
        });
      });

      localStorage.setItem('rider-token', 'test-token');
      localStorage.setItem('rider-refresh-token', 'test-refresh-token');

      // Logout
      act(() => {
        useAuthStore.getState().logout();
      });

      const state = useAuthStore.getState();
      expect(state.user).toBeNull();
      expect(state.token).toBeNull();
      expect(state.refreshToken).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(localStorage.getItem('rider-token')).toBeNull();
      expect(localStorage.getItem('rider-refresh-token')).toBeNull();
    });
  });

  describe('register', () => {
    it('successfully registers a new rider', async () => {
      const mockUserData = {
        user: {
          id: '1',
          email: 'newrider@example.com',
          phone: '+2348012345678',
          firstName: 'New',
          lastName: 'Rider',
          role: 'rider',
          isEmailVerified: false,
          isPhoneVerified: false,
        },
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      };

      (api.post as any).mockResolvedValueOnce({
        data: { data: mockUserData },
      });

      await act(async () => {
        await useAuthStore.getState().register({
          email: 'newrider@example.com',
          password: 'password123',
          firstName: 'New',
          lastName: 'Rider',
          phone: '+2348012345678',
        });
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.user?.email).toBe('newrider@example.com');
      expect(state.token).toBe('mock-access-token');
    });
  });

  describe('checkAuth', () => {
    it('validates stored token and retrieves user data', async () => {
      localStorage.setItem('rider-token', 'valid-token');

      const mockUserData = {
        id: '1',
        email: 'rider@example.com',
        firstName: 'John',
        lastName: 'Doe',
        role: 'rider',
        isEmailVerified: true,
        isPhoneVerified: true,
      };

      (api.get as any).mockResolvedValueOnce({
        data: { data: mockUserData },
      });

      await act(async () => {
        await useAuthStore.getState().checkAuth();
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.user?.email).toBe('rider@example.com');
      expect(state.isLoading).toBe(false);
    });

    it('clears invalid tokens', async () => {
      localStorage.setItem('rider-token', 'invalid-token');

      (api.get as any).mockRejectedValueOnce(new Error('Unauthorized'));

      await act(async () => {
        await useAuthStore.getState().checkAuth();
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.user).toBeNull();
      expect(localStorage.getItem('rider-token')).toBeNull();
    });
  });
});
