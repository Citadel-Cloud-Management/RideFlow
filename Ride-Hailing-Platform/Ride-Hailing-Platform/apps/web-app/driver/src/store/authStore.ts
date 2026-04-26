import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api } from '../services/api';

export interface Driver {
  id: string;
  email: string;
  phone?: string;
  firstName: string;
  lastName: string;
  role: 'driver';
  profilePhotoUrl?: string;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  rating?: number;
  totalRides?: number;
  isOnline?: boolean;
  vehicleType?: string;
  licensePlate?: string;
  verificationStatus?: 'pending' | 'verified' | 'rejected';
}

interface AuthState {
  driver: Driver | null;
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
  updateProfile: (data: Partial<Driver>) => Promise<void>;
  toggleOnlineStatus: (isOnline: boolean) => Promise<void>;
}

interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;
  vehicleType?: string;
  licensePlate?: string;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      driver: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: true,

      login: async (email: string, password: string) => {
        const response = await api.post('/auth/login', { email, password });
        const { user, accessToken, refreshToken } = response.data.data;

        if (user.role !== 'driver') {
          throw new Error('This app is for drivers only. Please use the rider app.');
        }

        localStorage.setItem('driver-token', accessToken);
        localStorage.setItem('driver-refresh-token', refreshToken);

        set({
          driver: {
            id: user.id,
            email: user.email,
            phone: user.phone,
            firstName: user.firstName,
            lastName: user.lastName,
            role: 'driver',
            profilePhotoUrl: user.profilePhotoUrl,
            isEmailVerified: user.isEmailVerified,
            isPhoneVerified: user.isPhoneVerified,
            rating: user.rating,
            totalRides: user.totalRides,
            isOnline: user.isOnline,
            vehicleType: user.vehicleType,
            licensePlate: user.licensePlate,
            verificationStatus: user.verificationStatus,
          },
          token: accessToken,
          refreshToken,
          isAuthenticated: true,
        });
      },

      loginWithPhone: async (phone: string) => {
        const response = await api.post('/auth/login/phone', { phone, role: 'driver' });
        return { deviceId: response.data.data.deviceId };
      },

      verifyOTP: async (phone: string, otp: string, deviceId: string) => {
        const response = await api.post('/auth/login/phone/verify', {
          phone,
          otp,
          deviceId,
        });

        const { user, accessToken, refreshToken, isNewUser } = response.data.data;

        localStorage.setItem('driver-token', accessToken);
        localStorage.setItem('driver-refresh-token', refreshToken);

        if (isNewUser) {
          set({
            token: accessToken,
            refreshToken,
            isAuthenticated: false,
            driver: null,
          });
          throw new Error('PROFILE_INCOMPLETE');
        }

        set({
          driver: {
            id: user.id,
            email: user.email,
            phone: user.phone,
            firstName: user.firstName,
            lastName: user.lastName,
            role: 'driver',
            profilePhotoUrl: user.profilePhotoUrl,
            isEmailVerified: user.isEmailVerified,
            isPhoneVerified: user.isPhoneVerified,
            rating: user.rating,
            totalRides: user.totalRides,
            isOnline: user.isOnline,
            vehicleType: user.vehicleType,
            licensePlate: user.licensePlate,
            verificationStatus: user.verificationStatus,
          },
          token: accessToken,
          refreshToken,
          isAuthenticated: true,
        });
      },

      register: async (data: RegisterData) => {
        const response = await api.post('/auth/register', {
          ...data,
          role: 'driver',
        });

        const { user, accessToken, refreshToken } = response.data.data;

        localStorage.setItem('driver-token', accessToken);
        localStorage.setItem('driver-refresh-token', refreshToken);

        set({
          driver: {
            id: user.id,
            email: user.email,
            phone: user.phone,
            firstName: user.firstName,
            lastName: user.lastName,
            role: 'driver',
            profilePhotoUrl: user.profilePhotoUrl,
            isEmailVerified: user.isEmailVerified || false,
            isPhoneVerified: user.isPhoneVerified || false,
            vehicleType: data.vehicleType,
            licensePlate: data.licensePlate,
            verificationStatus: 'pending',
          },
          token: accessToken,
          refreshToken,
          isAuthenticated: true,
        });
      },

      logout: () => {
        localStorage.removeItem('driver-token');
        localStorage.removeItem('driver-refresh-token');

        set({
          driver: null,
          token: null,
          refreshToken: null,
          isAuthenticated: false,
        });
      },

      checkAuth: async () => {
        const token = localStorage.getItem('driver-token');

        if (!token) {
          set({ isLoading: false });
          return;
        }

        try {
          const response = await api.get('/auth/me');
          const user = response.data.data || response.data;

          set({
            driver: {
              id: user.id,
              email: user.email,
              phone: user.phone,
              firstName: user.firstName,
              lastName: user.lastName,
              role: 'driver',
              profilePhotoUrl: user.profilePhotoUrl,
              isEmailVerified: user.isEmailVerified,
              isPhoneVerified: user.isPhoneVerified,
              rating: user.rating,
              totalRides: user.totalRides,
              isOnline: user.isOnline,
              vehicleType: user.vehicleType,
              licensePlate: user.licensePlate,
              verificationStatus: user.verificationStatus,
            },
            token,
            isAuthenticated: true,
            isLoading: false,
          });
        } catch {
          localStorage.removeItem('driver-token');
          localStorage.removeItem('driver-refresh-token');

          set({
            driver: null,
            token: null,
            refreshToken: null,
            isAuthenticated: false,
            isLoading: false,
          });
        }
      },

      updateProfile: async (data: Partial<Driver>) => {
        const response = await api.put('/drivers/profile', data);
        const driver = response.data.data || response.data;

        set({
          driver: {
            ...get().driver!,
            ...driver,
          },
        });
      },

      toggleOnlineStatus: async (isOnline: boolean) => {
        await api.put('/drivers/status', { isOnline });

        set({
          driver: {
            ...get().driver!,
            isOnline,
          },
        });
      },
    }),
    {
      name: 'driver-auth',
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
