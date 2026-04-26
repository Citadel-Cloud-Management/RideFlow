import { create } from 'zustand';
import { api } from '../services/api';

interface Admin {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'super_admin' | 'admin' | 'support';
  avatar?: string;
}

interface AuthState {
  admin: Admin | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()((set) => ({
  admin: null,
  isAuthenticated: false,
  isLoading: true,

  login: async (email: string, password: string) => {
    try {
      const response = await api.post('/auth/login', { email, password });
      const { user } = response.data.data;

      // Map user data to admin format
      const admin: Admin = {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role as 'super_admin' | 'admin' | 'support',
        avatar: user.profilePhotoUrl,
      };

      // Verify user has admin privileges
      if (!['admin', 'super_admin', 'support'].includes(user.role)) {
        throw new Error('Access denied. Admin privileges required.');
      }

      set({
        admin,
        isAuthenticated: true,
      });

      // No need to set Authorization header - cookies are sent automatically
    } catch (error) {
      throw error;
    }
  },

  logout: async () => {
    try {
      // Call logout endpoint to clear httpOnly cookies on server
      await api.post('/auth/logout');
    } catch {
      // Continue with local logout even if API call fails
    }

    set({
      admin: null,
      isAuthenticated: false,
    });
  },

  checkAuth: async () => {
    try {
      // Cookies are sent automatically with withCredentials: true
      const response = await api.get('/auth/me');
      const user = response.data.data || response.data;

      const admin: Admin = {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role as 'super_admin' | 'admin' | 'support',
        avatar: user.profilePhotoUrl,
      };

      set({
        admin,
        isAuthenticated: true,
        isLoading: false,
      });
    } catch {
      set({
        admin: null,
        isAuthenticated: false,
        isLoading: false,
      });
    }
  },
}));

// Initialize auth check on store creation
useAuthStore.getState().checkAuth();
