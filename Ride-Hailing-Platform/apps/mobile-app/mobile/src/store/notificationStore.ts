import { create } from 'zustand';
import { api } from '../services/api';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface NotificationPreferences {
  push: {
    enabled: boolean;
    rideUpdates: boolean;
    promotions: boolean;
    payments: boolean;
    security: boolean;
    driverArrival: boolean;
  };
  sms: {
    enabled: boolean;
    rideUpdates: boolean;
    security: boolean;
  };
  email: {
    enabled: boolean;
    receipts: boolean;
    promotions: boolean;
    newsletter: boolean;
    accountUpdates: boolean;
  };
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  body?: string;
  data?: Record<string, any>;
  read: boolean;
  createdAt: string;
}

interface NotificationState {
  preferences: NotificationPreferences;
  notifications: Notification[];
  unreadCount: number;
  deviceToken: string | null;
  isLoading: boolean;
  error: string | null;

  // Actions
  fetchPreferences: () => Promise<void>;
  updatePreferences: (preferences: Partial<NotificationPreferences>) => Promise<void>;
  registerDeviceToken: (token: string) => Promise<void>;
  unregisterDeviceToken: () => Promise<void>;
  fetchNotifications: () => Promise<void>;
  markAsRead: (notificationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;
  clearAll: () => Promise<void>;
  clearError: () => void;
}

const defaultPreferences: NotificationPreferences = {
  push: {
    enabled: true,
    rideUpdates: true,
    promotions: true,
    payments: true,
    security: true,
    driverArrival: true,
  },
  sms: {
    enabled: true,
    rideUpdates: true,
    security: true,
  },
  email: {
    enabled: true,
    receipts: true,
    promotions: false,
    newsletter: false,
    accountUpdates: true,
  },
};

export const useNotificationStore = create<NotificationState>((set, get) => ({
  preferences: defaultPreferences,
  notifications: [],
  unreadCount: 0,
  deviceToken: null,
  isLoading: false,
  error: null,

  fetchPreferences: async () => {
    try {
      set({ isLoading: true, error: null });

      // Try to get from API first
      const userStr = await AsyncStorage.getItem('user');
      if (userStr) {
        const user = JSON.parse(userStr);
        const response = await api.get(`/notifications/users/${user.id}/preferences`);
        set({
          preferences: response.data.data || defaultPreferences,
          isLoading: false,
        });
      } else {
        // Fall back to local storage
        const savedPrefs = await AsyncStorage.getItem('notificationPreferences');
        if (savedPrefs) {
          set({ preferences: JSON.parse(savedPrefs), isLoading: false });
        } else {
          set({ preferences: defaultPreferences, isLoading: false });
        }
      }
    } catch (error: any) {
      // If API fails, use local storage
      const savedPrefs = await AsyncStorage.getItem('notificationPreferences');
      set({
        preferences: savedPrefs ? JSON.parse(savedPrefs) : defaultPreferences,
        isLoading: false,
      });
    }
  },

  updatePreferences: async (newPreferences) => {
    try {
      set({ isLoading: true, error: null });

      const currentPrefs = get().preferences;
      const updatedPrefs = {
        push: { ...currentPrefs.push, ...newPreferences.push },
        sms: { ...currentPrefs.sms, ...newPreferences.sms },
        email: { ...currentPrefs.email, ...newPreferences.email },
      };

      // Save to local storage first
      await AsyncStorage.setItem('notificationPreferences', JSON.stringify(updatedPrefs));

      // Try to save to API
      const userStr = await AsyncStorage.getItem('user');
      if (userStr) {
        const user = JSON.parse(userStr);
        await api.put(`/notifications/users/${user.id}/preferences`, updatedPrefs);
      }

      set({ preferences: updatedPrefs, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to update preferences',
        isLoading: false,
      });
      throw error;
    }
  },

  registerDeviceToken: async (token: string) => {
    try {
      set({ isLoading: true, error: null });

      await api.post('/notifications/devices', {
        token,
        platform: 'ios', // or 'android' - should be dynamic
        deviceId: await AsyncStorage.getItem('deviceId'),
      });

      await AsyncStorage.setItem('pushToken', token);
      set({ deviceToken: token, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to register device',
        isLoading: false,
      });
    }
  },

  unregisterDeviceToken: async () => {
    try {
      set({ isLoading: true, error: null });

      const token = get().deviceToken || await AsyncStorage.getItem('pushToken');
      if (token) {
        await api.delete('/notifications/devices', { data: { token } });
        await AsyncStorage.removeItem('pushToken');
      }

      set({ deviceToken: null, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.error || 'Failed to unregister device',
        isLoading: false,
      });
    }
  },

  fetchNotifications: async () => {
    try {
      set({ isLoading: true, error: null });

      // For now, use local storage as notification center
      // In production, this would fetch from an API
      const savedNotifications = await AsyncStorage.getItem('notifications');
      const notifications = savedNotifications ? JSON.parse(savedNotifications) : [];
      const unreadCount = notifications.filter((n: Notification) => !n.read).length;

      set({ notifications, unreadCount, isLoading: false });
    } catch (error: any) {
      set({
        error: 'Failed to fetch notifications',
        isLoading: false,
      });
    }
  },

  markAsRead: async (notificationId: string) => {
    try {
      const notifications = get().notifications.map(n =>
        n.id === notificationId ? { ...n, read: true } : n
      );

      await AsyncStorage.setItem('notifications', JSON.stringify(notifications));

      const unreadCount = notifications.filter(n => !n.read).length;
      set({ notifications, unreadCount });
    } catch (error) {
      // Silent fail
    }
  },

  markAllAsRead: async () => {
    try {
      const notifications = get().notifications.map(n => ({ ...n, read: true }));
      await AsyncStorage.setItem('notifications', JSON.stringify(notifications));
      set({ notifications, unreadCount: 0 });
    } catch (error) {
      // Silent fail
    }
  },

  deleteNotification: async (notificationId: string) => {
    try {
      const notifications = get().notifications.filter(n => n.id !== notificationId);
      await AsyncStorage.setItem('notifications', JSON.stringify(notifications));
      const unreadCount = notifications.filter(n => !n.read).length;
      set({ notifications, unreadCount });
    } catch (error) {
      // Silent fail
    }
  },

  clearAll: async () => {
    try {
      await AsyncStorage.setItem('notifications', JSON.stringify([]));
      set({ notifications: [], unreadCount: 0 });
    } catch (error) {
      // Silent fail
    }
  },

  clearError: () => set({ error: null }),
}));
