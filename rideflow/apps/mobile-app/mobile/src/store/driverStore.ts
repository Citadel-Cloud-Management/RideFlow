import { create } from 'zustand';
import { api } from '../services/api';
import { socketService } from '../services/socket';

export interface DriverStats {
  todayEarnings: number;
  todayTrips: number;
  todayHours: number;
  weeklyEarnings: number;
  weeklyTrips: number;
  monthlyEarnings: number;
  monthlyTrips: number;
  rating: number;
  acceptanceRate: number;
  cancellationRate: number;
  totalRides: number;
}

export interface ActiveRide {
  id: string;
  status: 'accepted' | 'arriving' | 'arrived' | 'picked_up' | 'in_progress';
  pickup: {
    lat: number;
    lng: number;
    address: string;
  };
  dropoff: {
    lat: number;
    lng: number;
    address: string;
  };
  rider: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    rating: number;
  };
  estimatedFare: number;
  estimatedDistance: number;
  estimatedDuration: number;
  vehicleType: string;
  paymentMethod: string;
  startedAt?: string;
}

export interface RideRequest {
  id: string;
  pickup: { lat: number; lng: number; address: string };
  dropoff: { lat: number; lng: number; address: string };
  estimatedFare: number;
  estimatedDistance: number;
  estimatedDuration: number;
  riderName: string;
  riderRating: number;
  vehicleType: string;
  expiresAt: number;
}

interface DriverState {
  isOnline: boolean;
  stats: DriverStats;
  activeRide: ActiveRide | null;
  pendingRequest: RideRequest | null;
  isLoading: boolean;
  error: string | null;

  // Location
  currentLocation: { lat: number; lng: number } | null;

  // Actions
  goOnline: () => Promise<void>;
  goOffline: () => Promise<void>;
  fetchStats: () => Promise<void>;
  acceptRide: (rideId: string) => Promise<void>;
  declineRide: (rideId: string) => Promise<void>;
  updateRideStatus: (rideId: string, status: string) => Promise<void>;
  completeRide: (rideId: string) => Promise<void>;
  setCurrentLocation: (location: { lat: number; lng: number }) => void;
  setPendingRequest: (request: RideRequest | null) => void;
  setActiveRide: (ride: ActiveRide | null) => void;
  clearError: () => void;
}

export const useDriverStore = create<DriverState>((set, get) => ({
  isOnline: false,
  stats: {
    todayEarnings: 0,
    todayTrips: 0,
    todayHours: 0,
    weeklyEarnings: 0,
    weeklyTrips: 0,
    monthlyEarnings: 0,
    monthlyTrips: 0,
    rating: 0,
    acceptanceRate: 0,
    cancellationRate: 0,
    totalRides: 0,
  },
  activeRide: null,
  pendingRequest: null,
  isLoading: false,
  error: null,
  currentLocation: null,

  goOnline: async () => {
    try {
      set({ isLoading: true, error: null });
      await api.post('/drivers/status', { status: 'online' });
      socketService.goOnline();
      set({ isOnline: true, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to go online',
        isLoading: false,
      });
      throw error;
    }
  },

  goOffline: async () => {
    try {
      set({ isLoading: true, error: null });
      await api.post('/drivers/status', { status: 'offline' });
      socketService.goOffline();
      set({ isOnline: false, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to go offline',
        isLoading: false,
      });
      throw error;
    }
  },

  fetchStats: async () => {
    try {
      set({ isLoading: true });
      const response = await api.get('/drivers/stats');
      set({ stats: response.data.data, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to fetch stats',
        isLoading: false,
      });
    }
  },

  acceptRide: async (rideId) => {
    try {
      set({ isLoading: true, error: null });
      const response = await api.post(`/rides/${rideId}/accept`);
      set({
        activeRide: response.data.data,
        pendingRequest: null,
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to accept ride',
        isLoading: false,
        pendingRequest: null,
      });
      throw error;
    }
  },

  declineRide: async (rideId) => {
    try {
      await api.post(`/rides/${rideId}/decline`);
      set({ pendingRequest: null });
    } catch (error) {
      set({ pendingRequest: null });
    }
  },

  updateRideStatus: async (rideId, status) => {
    try {
      set({ isLoading: true, error: null });
      const response = await api.post(`/rides/${rideId}/status`, { status });
      set({
        activeRide: response.data.data,
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to update ride status',
        isLoading: false,
      });
      throw error;
    }
  },

  completeRide: async (rideId) => {
    try {
      set({ isLoading: true, error: null });
      await api.post(`/rides/${rideId}/complete`);
      set({
        activeRide: null,
        isLoading: false,
      });
      // Refresh stats after completing ride
      get().fetchStats();
    } catch (error: any) {
      set({
        error: error.response?.data?.error?.message || 'Failed to complete ride',
        isLoading: false,
      });
      throw error;
    }
  },

  setCurrentLocation: (location) => {
    set({ currentLocation: location });
    // Emit location to server if online
    if (get().isOnline) {
      socketService.updateLocation(location);
    }
  },

  setPendingRequest: (request) => set({ pendingRequest: request }),

  setActiveRide: (ride) => set({ activeRide: ride }),

  clearError: () => set({ error: null }),
}));
