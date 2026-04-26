import { create } from 'zustand';
import { persist } from 'zustand/middleware';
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
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      admin: null,
      token: null,
      isAuthenticated: false,
      isLoading: true,

      login: async (email: string, password: string) => {
        try {
          const response = await api.post('/auth/login', { email, password });
          const { user, accessToken } = response.data.data;
          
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
            token: accessToken,
            isAuthenticated: true,
          });

          api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
        } catch (error) {
          throw error;
        }
      },

      logout: () => {
        set({
          admin: null,
          token: null,
          isAuthenticated: false,
        });
        delete api.defaults.headers.common['Authorization'];
      },

      checkAuth: async () => {
        const { token } = get();

        if (!token) {
          set({ isLoading: false });
          return;
        }

        try {
          api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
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
            token: null,
            isAuthenticated: false,
            isLoading: false,
          });
          delete api.defaults.headers.common['Authorization'];
        }
      },
    }),
    {
      name: 'admin-auth',
      partialize: (state) => ({ token: state.token }),
      onRehydrateStorage: () => (state) => {
        state?.checkAuth();
      },
    }
  )
);
