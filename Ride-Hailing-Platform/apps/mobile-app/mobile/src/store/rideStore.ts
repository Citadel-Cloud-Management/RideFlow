import { create } from 'zustand';
import { api } from '../services/api';

export interface Location {
  lat: number;
  lng: number;
  address?: string;
}

export interface Driver {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  rating: number;
  vehicle: {
    make: string;
    model: string;
    color: string;
    licensePlate: string;
  };
}

export interface Ride {
  id: string;
  status: string;
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  estimatedFare: number;
  actualFare?: number;
  driver?: Driver;
  driverLocation?: Location;
  eta?: number;
}

export interface RideEstimate {
  vehicleType: string;
  estimatedFare: number;
  estimatedDuration: number;
  estimatedDistance: number;
  surgeMultiplier: number;
}

interface RideState {
  currentRide: Ride | null;
  estimates: RideEstimate[];
  isLoading: boolean;
  error: string | null;

  getEstimates: (pickup: Location, dropoff: Location) => Promise<void>;
  requestRide: (data: {
    pickup: Location;
    dropoff: Location;
    pickupAddress: string;
    dropoffAddress: string;
    vehicleType: string;
  }) => Promise<Ride>;
  cancelRide: (rideId: string, reason?: string) => Promise<void>;
  rateRide: (rideId: string, rating: number, review?: string) => Promise<void>;
  setCurrentRide: (ride: Ride | null) => void;
  updateDriverLocation: (location: Location, eta: number) => void;
  clearEstimates: () => void;
}

export const useRideStore = create<RideState>((set, get) => ({
  currentRide: null,
  estimates: [],
  isLoading: false,
  error: null,

  getEstimates: async (pickup, dropoff) => {
    try {
      set({ isLoading: true, error: null });

      const response = await api.post('/rides/estimate', { pickup, dropoff });
      set({ estimates: response.data.estimates, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.message || 'Failed to get estimates',
        isLoading: false,
      });
    }
  },

  requestRide: async (data) => {
    try {
      set({ isLoading: true, error: null });

      const response = await api.post('/rides', data);
      const ride = response.data.ride;

      set({ currentRide: ride, isLoading: false });
      return ride;
    } catch (error: any) {
      set({
        error: error.response?.data?.message || 'Failed to request ride',
        isLoading: false,
      });
      throw error;
    }
  },

  cancelRide: async (rideId, reason) => {
    try {
      set({ isLoading: true });

      await api.post(`/rides/${rideId}/cancel`, { reason });
      set({ currentRide: null, isLoading: false });
    } catch (error: any) {
      set({
        error: error.response?.data?.message || 'Failed to cancel ride',
        isLoading: false,
      });
      throw error;
    }
  },

  rateRide: async (rideId, rating, review) => {
    try {
      await api.post(`/rides/${rideId}/rating`, { rating, review });
      set({ currentRide: null });
    } catch (error: any) {
      set({ error: error.response?.data?.message || 'Failed to rate ride' });
    }
  },

  setCurrentRide: (ride) => set({ currentRide: ride }),

  updateDriverLocation: (location, eta) => {
    const { currentRide } = get();
    if (currentRide) {
      set({
        currentRide: {
          ...currentRide,
          driverLocation: location,
          eta,
        },
      });
    }
  },

  clearEstimates: () => set({ estimates: [] }),
}));
