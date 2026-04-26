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

describe('authStore - Driver', () => {
  beforeEach(() => {
    localStorage.clear();
    
    act(() => {
      useAuthStore.setState({
        driver: null,
        token: null,
        refreshToken: null,
        isAuthenticated: false,
        isLoading: false,
      });
    });

    vi.clearAllMocks();
  });

  describe('login', () => {
    it('successfully logs in a driver with email and password', async () => {
      const mockDriverData = {
        user: {
          id: '1',
          email: 'driver@example.com',
          firstName: 'John',
          lastName: 'Driver',
          role: 'driver',
          isEmailVerified: true,
          isPhoneVerified: true,
          vehicleType: 'sedan',
          licensePlate: 'ABC123',
        },
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      };

      (api.post as any).mockResolvedValueOnce({
        data: { data: mockDriverData },
      });

      await act(async () => {
        await useAuthStore.getState().login('driver@example.com', 'password123');
      });

      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.driver?.email).toBe('driver@example.com');
      expect(state.token).toBe('mock-access-token');
      expect(localStorage.getItem('driver-token')).toBe('mock-access-token');
    });

    it('rejects login for non-driver users', async () => {
      const mockUserData = {
        user: {
          id: '1',
          email: 'rider@example.com',
          firstName: 'Jane',
          lastName: 'Rider',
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

      await expect(
        act(async () => {
          await useAuthStore.getState().login('rider@example.com', 'password123');
        })
      ).rejects.toThrow('This app is for drivers only');
    });
  });

  describe('logout', () => {
    it('clears driver data and tokens on logout', () => {
      act(() => {
        useAuthStore.setState({
          driver: {
            id: '1',
            email: 'test@example.com',
            firstName: 'Test',
            lastName: 'Driver',
            role: 'driver',
            isEmailVerified: true,
            isPhoneVerified: true,
          },
          token: 'test-token',
          refreshToken: 'test-refresh-token',
          isAuthenticated: true,
        });
      });

      localStorage.setItem('driver-token', 'test-token');

      act(() => {
        useAuthStore.getState().logout();
      });

      const state = useAuthStore.getState();
      expect(state.driver).toBeNull();
      expect(state.token).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(localStorage.getItem('driver-token')).toBeNull();
    });
  });

  describe('toggleOnlineStatus', () => {
    it('updates driver online status', async () => {
      act(() => {
        useAuthStore.setState({
          driver: {
            id: '1',
            email: 'driver@example.com',
            firstName: 'Test',
            lastName: 'Driver',
            role: 'driver',
            isEmailVerified: true,
            isPhoneVerified: true,
            isOnline: false,
          },
          token: 'test-token',
          isAuthenticated: true,
        });
      });

      (api.put as any).mockResolvedValueOnce({});

      await act(async () => {
        await useAuthStore.getState().toggleOnlineStatus(true);
      });

      const state = useAuthStore.getState();
      expect(state.driver?.isOnline).toBe(true);
    });
  });
});
