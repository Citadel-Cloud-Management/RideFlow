import { create } from 'zustand';
import { persist } from 'zustand/middleware';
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
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  // Actions
  login: (email: string, password: string) => Promise<void>;
  loginWithPhone: (phone: string) => Promise<{ deviceId: string }>;
  verifyOTP: (phone: string, otp: string, deviceId: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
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

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: true,

      login: async (email: string, password: string) => {
        const response = await api.post('/auth/login', { email, password });
        const { user, accessToken, refreshToken } = response.data.data;

        if (user.role !== 'rider') {
          throw new Error('This app is for riders only. Please use the appropriate app.');
        }

        localStorage.setItem('rider-token', accessToken);
        localStorage.setItem('rider-refresh-token', refreshToken);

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
          token: accessToken,
          refreshToken,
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

        const { user, accessToken, refreshToken, isNewUser } = response.data.data;

        localStorage.setItem('rider-token', accessToken);
        localStorage.setItem('rider-refresh-token', refreshToken);

        if (isNewUser) {
          // User needs to complete profile
          set({
            token: accessToken,
            refreshToken,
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
          token: accessToken,
          refreshToken,
          isAuthenticated: true,
        });
      },

      register: async (data: RegisterData) => {
        const response = await api.post('/auth/register', {
          ...data,
          role: 'rider',
        });

        const { user, accessToken, refreshToken } = response.data.data;

        localStorage.setItem('rider-token', accessToken);
        localStorage.setItem('rider-refresh-token', refreshToken);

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
          token: accessToken,
          refreshToken,
          isAuthenticated: true,
        });
      },

      logout: () => {
        localStorage.removeItem('rider-token');
        localStorage.removeItem('rider-refresh-token');

        set({
          user: null,
          token: null,
          refreshToken: null,
          isAuthenticated: false,
        });
      },

      checkAuth: async () => {
        const token = localStorage.getItem('rider-token');

        if (!token) {
          set({ isLoading: false });
          return;
        }

        try {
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
            token,
            isAuthenticated: true,
            isLoading: false,
          });
        } catch {
          localStorage.removeItem('rider-token');
          localStorage.removeItem('rider-refresh-token');

          set({
            user: null,
            token: null,
            refreshToken: null,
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
    }),
    {
      name: 'rider-auth',
      partialize: (state) => ({
        token: state.token,
        refreshToken: state.refreshToken,
      }),
      onRehydrateStorage: () => (state) => {
        state?.checkAuth();
      },
    }
  )
);
