import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/services/api';
import { socketService } from '@/services/socket';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { testUser, mockApiResponse, mockApiError } from '@/test/utils';

// Mock dependencies
jest.mock('@/services/api');
jest.mock('@/services/socket');

describe('authStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset store state
    useAuthStore.setState({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
      phoneNumber: null,
      otpSent: false,
      isNewUser: false,
    });
  });

  describe('login', () => {
    it('successfully logs in with email and password', async () => {
      const mockResponse = mockApiResponse({
        accessToken: 'mock-token',
        refreshToken: 'mock-refresh-token',
        user: testUser,
      });

      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.login('test@example.com', 'password123');
      });

      expect(api.post).toHaveBeenCalledWith('/auth/login', {
        email: 'test@example.com',
        password: 'password123',
      });

      expect(AsyncStorage.setItem).toHaveBeenCalledWith('token', 'mock-token');
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('refreshToken', 'mock-refresh-token');
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('user', JSON.stringify(testUser));

      expect(socketService.connect).toHaveBeenCalledWith('mock-token');

      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.user).toEqual(testUser);
      expect(result.current.token).toBe('mock-token');
    });

    it('handles login failure', async () => {
      const mockError = mockApiError('Invalid credentials');
      (api.post as jest.Mock).mockRejectedValue(mockError);

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        try {
          await result.current.login('test@example.com', 'wrongpassword');
        } catch (error) {
          // Expected to throw
        }
      });

      expect(result.current.error).toBe('Invalid credentials');
      expect(result.current.isAuthenticated).toBe(false);
      expect(socketService.connect).not.toHaveBeenCalled();
    });

    it('sets loading state during login', async () => {
      (api.post as jest.Mock).mockImplementation(
        () => new Promise((resolve) => setTimeout(resolve, 100))
      );

      const { result } = renderHook(() => useAuthStore());

      act(() => {
        result.current.login('test@example.com', 'password123');
      });

      expect(result.current.isLoading).toBe(true);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe('loginWithPhone', () => {
    it('successfully sends OTP to phone number', async () => {
      const mockResponse = mockApiResponse({ success: true });
      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.loginWithPhone('+2348012345678');
      });

      expect(api.post).toHaveBeenCalledWith('/auth/login/phone', {
        phone: '+2348012345678',
      });

      expect(result.current.otpSent).toBe(true);
      expect(result.current.phoneNumber).toBe('+2348012345678');
    });

    it('handles OTP send failure', async () => {
      const mockError = mockApiError('Failed to send OTP');
      (api.post as jest.Mock).mockRejectedValue(mockError);

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        try {
          await result.current.loginWithPhone('+2348012345678');
        } catch (error) {
          // Expected to throw
        }
      });

      expect(result.current.error).toBe('Failed to send OTP');
      expect(result.current.otpSent).toBe(false);
    });
  });

  describe('verifyOTP', () => {
    it('successfully verifies OTP for existing user', async () => {
      const mockResponse = mockApiResponse({
        isNewUser: false,
        accessToken: 'mock-token',
        refreshToken: 'mock-refresh-token',
        user: testUser,
      });

      (api.post as jest.Mock).mockResolvedValue(mockResponse);
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue('device-123');

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.verifyOTP('+2348012345678', '123456');
      });

      expect(api.post).toHaveBeenCalledWith(
        '/auth/login/phone/verify',
        { phone: '+2348012345678', otp: '123456' },
        { headers: { 'x-device-id': 'device-123' } }
      );

      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.user).toEqual(testUser);
      expect(result.current.isNewUser).toBe(false);
    });

    it('handles new user after OTP verification', async () => {
      const mockResponse = mockApiResponse({
        isNewUser: true,
      });

      (api.post as jest.Mock).mockResolvedValue(mockResponse);
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue('device-123');

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.verifyOTP('+2348012345678', '123456');
      });

      expect(result.current.isNewUser).toBe(true);
      expect(result.current.isAuthenticated).toBe(false);
      expect(result.current.phoneNumber).toBe('+2348012345678');
    });

    it('handles invalid OTP', async () => {
      const mockError = mockApiError('Invalid OTP');
      (api.post as jest.Mock).mockRejectedValue(mockError);
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue('device-123');

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        try {
          await result.current.verifyOTP('+2348012345678', '000000');
        } catch (error) {
          // Expected to throw
        }
      });

      expect(result.current.error).toBe('Invalid OTP');
      expect(result.current.isAuthenticated).toBe(false);
    });

    it('generates device ID if not present', async () => {
      const mockResponse = mockApiResponse({
        isNewUser: false,
        accessToken: 'mock-token',
        refreshToken: 'mock-refresh-token',
        user: testUser,
      });

      (api.post as jest.Mock).mockResolvedValue(mockResponse);
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.verifyOTP('+2348012345678', '123456');
      });

      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        'deviceId',
        expect.stringContaining('device_')
      );
    });
  });

  describe('register', () => {
    it('successfully registers a new user', async () => {
      const mockResponse = mockApiResponse({
        accessToken: 'mock-token',
        refreshToken: 'mock-refresh-token',
        user: testUser,
      });

      (api.post as jest.Mock).mockResolvedValue(mockResponse);

      const { result } = renderHook(() => useAuthStore());

      const registerData = {
        phone: '+2348012345678',
        email: 'test@example.com',
        firstName: 'John',
        lastName: 'Doe',
        password: 'password123',
        role: 'rider' as const,
      };

      await act(async () => {
        await result.current.register(registerData);
      });

      expect(api.post).toHaveBeenCalledWith('/auth/register', registerData);
      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.user).toEqual(testUser);
    });

    it('handles registration failure', async () => {
      const mockError = mockApiError('Email already exists');
      (api.post as jest.Mock).mockRejectedValue(mockError);

      const { result } = renderHook(() => useAuthStore());

      const registerData = {
        phone: '+2348012345678',
        email: 'existing@example.com',
        firstName: 'John',
        lastName: 'Doe',
        password: 'password123',
        role: 'rider' as const,
      };

      await act(async () => {
        try {
          await result.current.register(registerData);
        } catch (error) {
          // Expected to throw
        }
      });

      expect(result.current.error).toBe('Email already exists');
      expect(result.current.isAuthenticated).toBe(false);
    });
  });

  describe('logout', () => {
    it('successfully logs out user', async () => {
      (api.post as jest.Mock).mockResolvedValue(mockApiResponse({}));

      // Set initial authenticated state
      useAuthStore.setState({
        user: testUser,
        token: 'mock-token',
        refreshToken: 'mock-refresh-token',
        isAuthenticated: true,
      });

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.logout();
      });

      expect(api.post).toHaveBeenCalledWith('/auth/logout');
      expect(socketService.disconnect).toHaveBeenCalled();
      expect(AsyncStorage.multiRemove).toHaveBeenCalledWith([
        'token',
        'refreshToken',
        'user',
      ]);

      expect(result.current.isAuthenticated).toBe(false);
      expect(result.current.user).toBeNull();
      expect(result.current.token).toBeNull();
    });

    it('logs out locally even if API call fails', async () => {
      (api.post as jest.Mock).mockRejectedValue(new Error('Network error'));

      useAuthStore.setState({
        user: testUser,
        token: 'mock-token',
        isAuthenticated: true,
      });

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.logout();
      });

      expect(socketService.disconnect).toHaveBeenCalled();
      expect(result.current.isAuthenticated).toBe(false);
    });
  });

  describe('checkAuth', () => {
    it('restores authentication from storage', async () => {
      (AsyncStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'token') return Promise.resolve('stored-token');
        if (key === 'user') return Promise.resolve(JSON.stringify(testUser));
        return Promise.resolve(null);
      });

      const mockResponse = mockApiResponse(testUser);
      (api.get as jest.Mock).mockResolvedValue(mockResponse);

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.checkAuth();
      });

      expect(api.get).toHaveBeenCalledWith('/auth/me');
      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.user).toEqual(testUser);
    });

    it('attempts token refresh when token is invalid', async () => {
      (AsyncStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'token') return Promise.resolve('invalid-token');
        if (key === 'user') return Promise.resolve(JSON.stringify(testUser));
        if (key === 'refreshToken') return Promise.resolve('refresh-token');
        return Promise.resolve(null);
      });

      (api.get as jest.Mock).mockRejectedValue(mockApiError('Unauthorized', 401));
      (api.post as jest.Mock).mockResolvedValue(
        mockApiResponse({
          accessToken: 'new-token',
          refreshToken: 'new-refresh-token',
        })
      );

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.checkAuth();
      });

      expect(api.post).toHaveBeenCalledWith('/auth/refresh', {
        refreshToken: 'refresh-token',
      });
    });
  });

  describe('updateProfile', () => {
    it('successfully updates user profile', async () => {
      const updatedUser = { ...testUser, firstName: 'Jane' };
      const mockResponse = mockApiResponse(updatedUser);
      (api.put as jest.Mock).mockResolvedValue(mockResponse);

      useAuthStore.setState({ user: testUser });

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        await result.current.updateProfile({ firstName: 'Jane' });
      });

      expect(api.put).toHaveBeenCalledWith('/users/profile', {
        firstName: 'Jane',
      });
      expect(result.current.user).toEqual(updatedUser);
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        'user',
        JSON.stringify(updatedUser)
      );
    });

    it('handles profile update failure', async () => {
      const mockError = mockApiError('Update failed');
      (api.put as jest.Mock).mockRejectedValue(mockError);

      useAuthStore.setState({ user: testUser });

      const { result } = renderHook(() => useAuthStore());

      await act(async () => {
        try {
          await result.current.updateProfile({ firstName: 'Jane' });
        } catch (error) {
          // Expected to throw
        }
      });

      expect(result.current.error).toBe('Update failed');
    });
  });

  describe('clearError', () => {
    it('clears error state', () => {
      useAuthStore.setState({ error: 'Some error' });

      const { result } = renderHook(() => useAuthStore());

      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe('resetOTPState', () => {
    it('resets OTP-related state', () => {
      useAuthStore.setState({
        otpSent: true,
        isNewUser: true,
        phoneNumber: '+2348012345678',
      });

      const { result } = renderHook(() => useAuthStore());

      act(() => {
        result.current.resetOTPState();
      });

      expect(result.current.otpSent).toBe(false);
      expect(result.current.isNewUser).toBe(false);
      expect(result.current.phoneNumber).toBeNull();
    });
  });
});
