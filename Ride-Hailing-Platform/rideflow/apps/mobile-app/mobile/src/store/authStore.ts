import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../services/api';
import { socketService } from '../services/socket';
import * as authService from '../services/auth';

interface User {
  id: string;
  email: string;
  phone: string;
  phoneVerified: boolean;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  role: 'rider' | 'driver';
  profilePhotoUrl?: string;
  status: string;
}

interface AuthState {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  // Phone verification state
  phoneNumber: string | null;
  otpSent: boolean;
  isNewUser: boolean;

  // Actions
  login: (email: string, password: string) => Promise<void>;
  loginWithPhone: (phone: string) => Promise<void>;
  verifyOTP: (phone: string, otp: string) => Promise<void>;
  resendOTP: (phone: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  completeProfile: (data: ProfileData) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithApple: () => Promise<void>;
  loginWithFacebook: () => Promise<void>;
  loginWithOAuth: (provider: 'google' | 'apple' | 'facebook') => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  refreshAccessToken: () => Promise<void>;
  updateProfile: (data: Partial<User>) => Promise<void>;
  clearError: () => void;
  resetOTPState: () => void;
}

interface RegisterData {
  phone: string;
  email: string;
  firstName: string;
  lastName: string;
  password: string;
  role: 'rider' | 'driver';
}

interface ProfileData {
  firstName: string;
  lastName: string;
  email?: string;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: true,
  error: null,
  phoneNumber: null,
  otpSent: false,
  isNewUser: false,

  // Email/Password Login
  login: async (email, password) => {
    try {
      set({ isLoading: true, error: null });

      const response = await api.post('/auth/login', { email, password });
      const { data } = response.data;

      await AsyncStorage.setItem('token', data.accessToken);
      await AsyncStorage.setItem('refreshToken', data.refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(data.user));

      // Connect to socket
      socketService.connect(data.accessToken);

      set({
        user: data.user,
        token: data.accessToken,
        refreshToken: data.refreshToken,
        isAuthenticated: true,
        isLoading: false
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Login failed',
        isLoading: false,
      });
      throw error;
    }
  },

  // Phone Login - Step 1: Send OTP
  loginWithPhone: async (phone) => {
    try {
      set({ isLoading: true, error: null });

      const response = await api.post('/auth/login/phone', { phone });

      if (response.data.success) {
        set({
          phoneNumber: phone,
          otpSent: true,
          isLoading: false
        });
      }
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to send OTP',
        isLoading: false,
        otpSent: false,
      });
      throw error;
    }
  },

  // Phone Login - Step 2: Verify OTP
  verifyOTP: async (phone, otp) => {
    try {
      set({ isLoading: true, error: null });

      const deviceId = await AsyncStorage.getItem('deviceId') ||
        `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      await AsyncStorage.setItem('deviceId', deviceId);

      const response = await api.post('/auth/login/phone/verify', {
        phone,
        otp
      }, {
        headers: { 'x-device-id': deviceId }
      });

      const { data } = response.data;

      if (data.isNewUser) {
        // New user - need to complete profile
        set({
          isNewUser: true,
          phoneNumber: phone,
          isLoading: false
        });
      } else {
        // Existing user - login complete
        await AsyncStorage.setItem('token', data.accessToken);
        await AsyncStorage.setItem('refreshToken', data.refreshToken);
        await AsyncStorage.setItem('user', JSON.stringify(data.user));

        socketService.connect(data.accessToken);

        set({
          user: data.user,
          token: data.accessToken,
          refreshToken: data.refreshToken,
          isAuthenticated: true,
          isNewUser: false,
          otpSent: false,
          phoneNumber: null,
          isLoading: false
        });
      }
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Invalid OTP',
        isLoading: false,
      });
      throw error;
    }
  },

  // Resend OTP
  resendOTP: async (phone) => {
    try {
      set({ isLoading: true, error: null });

      await api.post('/auth/login/phone/resend', { phone });

      set({ isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to resend OTP',
        isLoading: false,
      });
      throw error;
    }
  },

  // Register with email/password
  register: async (data) => {
    try {
      set({ isLoading: true, error: null });

      const response = await api.post('/auth/register', data);
      const { data: responseData } = response.data;

      await AsyncStorage.setItem('token', responseData.accessToken);
      await AsyncStorage.setItem('refreshToken', responseData.refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(responseData.user));

      socketService.connect(responseData.accessToken);

      set({
        user: responseData.user,
        token: responseData.accessToken,
        refreshToken: responseData.refreshToken,
        isAuthenticated: true,
        isLoading: false
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Registration failed',
        isLoading: false,
      });
      throw error;
    }
  },

  // Complete profile for new phone users
  completeProfile: async (data) => {
  loginWithGoogle: () => Promise<void>;
  loginWithApple: () => Promise<void>;
  loginWithFacebook: () => Promise<void>;
  loginWithOAuth: (provider: 'google' | 'apple' | 'facebook') => Promise<void>;
    try {
      set({ isLoading: true, error: null });

      const response = await api.post('/users/profile/complete', data);
      const { user, accessToken, refreshToken } = response.data.data;

      await AsyncStorage.setItem('token', accessToken);
      await AsyncStorage.setItem('refreshToken', refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(user));

      socketService.connect(accessToken);

      set({
        user,
        token: accessToken,
        refreshToken,
        isAuthenticated: true,
        isNewUser: false,
        otpSent: false,
        phoneNumber: null,
        isLoading: false
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to complete profile',
        isLoading: false,
      });
      throw error;
    }
  },


  // OAuth with Google using PKCE
  loginWithGoogle: async () => {
    try {
      set({ isLoading: true, error: null });

      const result = await authService.loginWithGoogle();

      await AsyncStorage.setItem('token', result.accessToken);
      await AsyncStorage.setItem('refreshToken', result.refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(result.user));

      socketService.connect(result.accessToken);

      set({
        user: result.user,
        token: result.accessToken,
        refreshToken: result.refreshToken,
        isAuthenticated: true,
        isNewUser: result.isNewUser,
        isLoading: false
      });
    } catch (error: any) {
      set({
        error: error.message || 'Google authentication failed',
        isLoading: false,
      });
      throw error;
    }
  },

  // OAuth with Apple using PKCE
  loginWithApple: async () => {
    try {
      set({ isLoading: true, error: null });

      const result = await authService.loginWithApple();

      await AsyncStorage.setItem('token', result.accessToken);
      await AsyncStorage.setItem('refreshToken', result.refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(result.user));

      socketService.connect(result.accessToken);

      set({
        user: result.user,
        token: result.accessToken,
        refreshToken: result.refreshToken,
        isAuthenticated: true,
        isNewUser: result.isNewUser,
        isLoading: false
      });
    } catch (error: any) {
      set({
        error: error.message || 'Apple authentication failed',
        isLoading: false,
      });
      throw error;
    }
  },

  // OAuth with Facebook using PKCE
  loginWithFacebook: async () => {
    try {
      set({ isLoading: true, error: null });

      const result = await authService.loginWithFacebook();

      await AsyncStorage.setItem('token', result.accessToken);
      await AsyncStorage.setItem('refreshToken', result.refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(result.user));

      socketService.connect(result.accessToken);

      set({
        user: result.user,
        token: result.accessToken,
        refreshToken: result.refreshToken,
        isAuthenticated: true,
        isNewUser: result.isNewUser,
        isLoading: false
      });
    } catch (error: any) {
      set({
        error: error.message || 'Facebook authentication failed',
        isLoading: false,
      });
      throw error;
    }
  },

  // Generic OAuth login
  loginWithOAuth: async (provider: 'google' | 'apple' | 'facebook') => {
    try {
      set({ isLoading: true, error: null });

      const result = await authService.loginWithOAuth(provider);

      await AsyncStorage.setItem('token', result.accessToken);
      await AsyncStorage.setItem('refreshToken', result.refreshToken);
      await AsyncStorage.setItem('user', JSON.stringify(result.user));

      socketService.connect(result.accessToken);

      set({
        user: result.user,
        token: result.accessToken,
        refreshToken: result.refreshToken,
        isAuthenticated: true,
        isNewUser: result.isNewUser,
        isLoading: false
      });
    } catch (error: any) {
      set({
        error: error.message || `${provider} authentication failed`,
        isLoading: false,
      });
      throw error;
    }
  },
  logout: async () => {
    try {
      // Call logout endpoint
      await api.post('/auth/logout');
    } catch (error) {
      // Continue with local logout even if API fails
    }

    socketService.disconnect();
    await AsyncStorage.multiRemove(['token', 'refreshToken', 'user']);

    set({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      otpSent: false,
      isNewUser: false,
      phoneNumber: null,
    });
  },

  checkAuth: async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const userStr = await AsyncStorage.getItem('user');

      if (token && userStr) {
        const user = JSON.parse(userStr);

        // Verify token is still valid
        try {
          const response = await api.get('/auth/me');
          const updatedUser = response.data.data;

          await AsyncStorage.setItem('user', JSON.stringify(updatedUser));
          socketService.connect(token);

          set({
            user: updatedUser,
            token,
            isAuthenticated: true,
            isLoading: false
          });
        } catch (error) {
          // Token invalid, try to refresh
          await get().refreshAccessToken();
        }
      } else {
        set({ isLoading: false });
      }
    } catch (error) {
      set({ isLoading: false });
    }
  },

  refreshAccessToken: async () => {
    try {
      const refreshToken = await AsyncStorage.getItem('refreshToken');

      if (!refreshToken) {
        throw new Error('No refresh token');
      }

      const response = await api.post('/auth/refresh', { refreshToken });
      const { data } = response.data;

      await AsyncStorage.setItem('token', data.accessToken);
      await AsyncStorage.setItem('refreshToken', data.refreshToken);

      socketService.connect(data.accessToken);

      set({
        token: data.accessToken,
        refreshToken: data.refreshToken
      });
    } catch (error) {
      // Refresh failed, logout
      await get().logout();
    }
  },

  updateProfile: async (data) => {
    try {
      set({ isLoading: true, error: null });

      const response = await api.put('/users/profile', data);
      const updatedUser = response.data.data;

      await AsyncStorage.setItem('user', JSON.stringify(updatedUser));
      set({ user: updatedUser, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to update profile',
        isLoading: false,
      });
      throw error;
    }
  },

  clearError: () => set({ error: null }),

  resetOTPState: () => set({
    otpSent: false,
    isNewUser: false,
    phoneNumber: null
  }),
}));
