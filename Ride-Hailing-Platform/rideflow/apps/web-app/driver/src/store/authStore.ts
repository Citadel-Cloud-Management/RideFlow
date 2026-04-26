import { create } from 'zustand';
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
  isAuthenticated: boolean;
  isLoading: boolean;

  // Actions
  login: (email: string, password: string) => Promise<void>;
  loginWithPhone: (phone: string) => Promise<{ deviceId: string }>;
  verifyOTP: (phone: string, otp: string, deviceId: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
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

export const useAuthStore = create<AuthState>()((set, get) => ({
  driver: null,
  isAuthenticated: false,
  isLoading: true,

  login: async (email: string, password: string) => {
    const response = await api.post('/auth/login', { email, password });
    const { user } = response.data.data;

    if (user.role !== 'driver') {
      throw new Error('This app is for drivers only. Please use the rider app.');
    }

    // Cookies are set automatically by the server (httpOnly)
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

    const { user, isNewUser } = response.data.data;

    // Cookies are set automatically by the server (httpOnly)

    if (isNewUser) {
      set({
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
      isAuthenticated: true,
    });
  },

  register: async (data: RegisterData) => {
    const response = await api.post('/auth/register', {
      ...data,
      role: 'driver',
    });

    const { user } = response.data.data;

    // Cookies are set automatically by the server (httpOnly)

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
      driver: null,
      isAuthenticated: false,
    });
  },

  checkAuth: async () => {
    try {
      // Cookies are sent automatically with withCredentials: true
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
        isAuthenticated: true,
        isLoading: false,
      });
    } catch {
      set({
        driver: null,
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
}));

// Initialize auth check on store creation
useAuthStore.getState().checkAuth();
