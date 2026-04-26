import { create } from 'zustand';
import { api } from '../services/api';

export interface User {
  id: string;
  email: string;
  phone?: string;
  firstName: string;
  lastName: string;
  role: 'rider';
  profilePhotoUrl?: string;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  rating?: number;
  totalRides?: number;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  // Actions
  login: (email: string, password: string) => Promise<void>;
  loginWithPhone: (phone: string) => Promise<{ deviceId: string }>;
  verifyOTP: (phone: string, otp: string, deviceId: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  loginWithOAuth: (provider: 'google' | 'apple', token: string) => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  updateProfile: (data: Partial<User>) => Promise<void>;
}

interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  login: async (email: string, password: string) => {
    const response = await api.post('/auth/login', { email, password });
    const { user } = response.data.data;

    if (user.role !== 'rider') {
      throw new Error('This app is for riders only. Please use the appropriate app.');
    }

    // Cookies are set automatically by the server (httpOnly)
    set({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
        role: 'rider',
        profilePhotoUrl: user.profilePhotoUrl,
        isEmailVerified: user.isEmailVerified,
        isPhoneVerified: user.isPhoneVerified,
        rating: user.rating,
        totalRides: user.totalRides,
      },
      isAuthenticated: true,
    });
  },

  loginWithPhone: async (phone: string) => {
    const response = await api.post('/auth/login/phone', { phone });
    return { deviceId: response.data.data.deviceId };
  },

  verifyOTP: async (phone: string, otp: string, deviceId: string) => {
    const response = await api.post('/auth/login/phone/verify', {
      phone,
      otp,
      deviceId,
    });

    const { user, isNewUser } = response.data.data;

    // Cookies are set automatically by the server (httpOnly)

    if (isNewUser) {
      // User needs to complete profile
      set({
        isAuthenticated: false,
        user: null,
      });
      throw new Error('PROFILE_INCOMPLETE');
    }

    set({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
        role: 'rider',
        profilePhotoUrl: user.profilePhotoUrl,
        isEmailVerified: user.isEmailVerified,
        isPhoneVerified: user.isPhoneVerified,
        rating: user.rating,
        totalRides: user.totalRides,
      },
      isAuthenticated: true,
    });
  },

  register: async (data: RegisterData) => {
    const response = await api.post('/auth/register', {
      ...data,
      role: 'rider',
    });

    const { user } = response.data.data;

    // Cookies are set automatically by the server (httpOnly)

    set({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
        role: 'rider',
        profilePhotoUrl: user.profilePhotoUrl,
        isEmailVerified: user.isEmailVerified || false,
        isPhoneVerified: user.isPhoneVerified || false,
      },
      isAuthenticated: true,
    });
  },

  loginWithOAuth: async (provider: 'google' | 'apple', token: string) => {
    const response = await api.post(`/auth/oauth/${provider}`, { token });
    const { user } = response.data.data;

    if (user.role !== 'rider') {
      throw new Error('This app is for riders only. Please use the appropriate app.');
    }

    // Cookies are set automatically by the server (httpOnly)

    set({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
        role: 'rider',
        profilePhotoUrl: user.profilePhotoUrl,
        isEmailVerified: user.isEmailVerified,
        isPhoneVerified: user.isPhoneVerified,
        rating: user.rating,
        totalRides: user.totalRides,
      },
      isAuthenticated: true,
    });
  },

  logout: async () => {
    try {
      // Call logout endpoint to clear httpOnly cookies on server
      await api.post('/auth/logout');
    } catch {
      // Continue with local logout even if API call fails
    }

    set({
      user: null,
      isAuthenticated: false,
    });
  },

  checkAuth: async () => {
    try {
      // Cookies are sent automatically with withCredentials: true
      const response = await api.get('/auth/me');
      const user = response.data.data || response.data;

      set({
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
          firstName: user.firstName,
          lastName: user.lastName,
          role: 'rider',
          profilePhotoUrl: user.profilePhotoUrl,
          isEmailVerified: user.isEmailVerified,
          isPhoneVerified: user.isPhoneVerified,
          rating: user.rating,
          totalRides: user.totalRides,
        },
        isAuthenticated: true,
        isLoading: false,
      });
    } catch {
      set({
        user: null,
        isAuthenticated: false,
        isLoading: false,
      });
    }
  },

  updateProfile: async (data: Partial<User>) => {
    const response = await api.put('/users/profile', data);
    const user = response.data.data || response.data;

    set({
      user: {
        ...get().user!,
        ...user,
      },
    });
  },
}));

// Initialize auth check on store creation
useAuthStore.getState().checkAuth();
