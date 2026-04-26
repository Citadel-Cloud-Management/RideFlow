import api from './api';

// =============================================================================
// Types
// =============================================================================

export interface Location {
  lat: number;
  lng: number;
  address?: string;
}

export interface RideEstimate {
  vehicleType: string;
  vehicleName: string;
  estimatedFare: number;
  estimatedDuration: number; // in minutes
  estimatedDistance: number; // in km
  surgeMultiplier: number;
  eta: number; // driver arrival time in minutes
}

export interface Driver {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  rating: number;
  totalRides: number;
  profilePhotoUrl?: string;
  vehicle: {
    make: string;
    model: string;
    color: string;
    licensePlate: string;
    year: number;
  };
}

export interface Ride {
  id: string;
  status: RideStatus;
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  vehicleType: string;
  estimatedFare: number;
  actualFare?: number;
  estimatedDuration: number;
  estimatedDistance: number;
  surgeMultiplier: number;
  driver?: Driver;
  driverLocation?: Location;
  eta?: number;
  paymentMethod: string;
  paymentStatus: string;
  rating?: number;
  review?: string;
  createdAt: string;
  acceptedAt?: string;
  arrivedAt?: string;
  startedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
}

export type RideStatus =
  | 'pending'
  | 'searching'
  | 'accepted'
  | 'arriving'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface SavedPlace {
  id: string;
  name: string;
  type: 'home' | 'work' | 'other';
  address: string;
  location: Location;
}

export interface RideHistoryParams {
  page?: number;
  limit?: number;
  status?: RideStatus;
  startDate?: string;
  endDate?: string;
}

export interface RideHistoryResponse {
  rides: Ride[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// =============================================================================
// Ride Service
// =============================================================================

class RideService {
  /**
   * Get fare estimates for a ride
   */
  async getEstimates(pickup: Location, dropoff: Location): Promise<RideEstimate[]> {
    const response = await api.post('/rides/estimate', { pickup, dropoff });
    return response.data.estimates || response.data;
  }

  /**
   * Request a new ride
   */
  async requestRide(params: {
    pickup: Location;
    dropoff: Location;
    pickupAddress: string;
    dropoffAddress: string;
    vehicleType: string;
    paymentMethod?: string;
    promoCode?: string;
    scheduledTime?: string;
  }): Promise<Ride> {
    const response = await api.post('/rides', params);
    return response.data.ride || response.data;
  }

  /**
   * Get ride details by ID
   */
  async getRide(rideId: string): Promise<Ride> {
    const response = await api.get(`/rides/${rideId}`);
    return response.data.ride || response.data;
  }

  /**
   * Get current active ride (if any)
   */
  async getCurrentRide(): Promise<Ride | null> {
    try {
      const response = await api.get('/rides/current');
      return response.data.ride || response.data || null;
    } catch (error: any) {
      if (error.response?.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Cancel a ride
   */
  async cancelRide(rideId: string, reason?: string): Promise<void> {
    await api.post(`/rides/${rideId}/cancel`, { reason });
  }

  /**
   * Rate and review a completed ride
   */
  async rateRide(rideId: string, rating: number, review?: string): Promise<void> {
    await api.post(`/rides/${rideId}/rating`, { rating, review });
  }

  /**
   * Add tip to a completed ride
   */
  async addTip(rideId: string, amount: number): Promise<void> {
    await api.post(`/rides/${rideId}/tip`, { amount });
  }

  /**
   * Get ride history
   */
  async getRideHistory(params?: RideHistoryParams): Promise<RideHistoryResponse> {
    const response = await api.get('/rides/history', { params });
    return response.data;
  }

  /**
   * Get saved places
   */
  async getSavedPlaces(): Promise<SavedPlace[]> {
    const response = await api.get('/users/places');
    return response.data.places || response.data || [];
  }

  /**
   * Add a saved place
   */
  async addSavedPlace(place: Omit<SavedPlace, 'id'>): Promise<SavedPlace> {
    const response = await api.post('/users/places', place);
    return response.data.place || response.data;
  }

  /**
   * Update a saved place
   */
  async updateSavedPlace(placeId: string, updates: Partial<SavedPlace>): Promise<SavedPlace> {
    const response = await api.put(`/users/places/${placeId}`, updates);
    return response.data.place || response.data;
  }

  /**
   * Delete a saved place
   */
  async deleteSavedPlace(placeId: string): Promise<void> {
    await api.delete(`/users/places/${placeId}`);
  }

  /**
   * Geocode an address to coordinates
   */
  async geocodeAddress(address: string): Promise<Location & { formattedAddress: string }> {
    const response = await api.get('/maps/geocode', { params: { address } });
    return response.data;
  }

  /**
   * Reverse geocode coordinates to address
   */
  async reverseGeocode(lat: number, lng: number): Promise<string> {
    const response = await api.get('/maps/reverse-geocode', { params: { lat, lng } });
    return response.data.address || response.data;
  }

  /**
   * Search for places/addresses
   */
  async searchPlaces(query: string, location?: Location): Promise<Array<{
    placeId: string;
    description: string;
    mainText: string;
    secondaryText: string;
  }>> {
    const response = await api.get('/maps/search', {
      params: {
        query,
        lat: location?.lat,
        lng: location?.lng
      }
    });
    return response.data.predictions || response.data || [];
  }

  /**
   * Get place details by place ID
   */
  async getPlaceDetails(placeId: string): Promise<Location & { address: string }> {
    const response = await api.get(`/maps/place/${placeId}`);
    return response.data;
  }

  /**
   * Get route between two points
   */
  async getRoute(origin: Location, destination: Location): Promise<{
    distance: number;
    duration: number;
    polyline: string;
  }> {
    const response = await api.post('/maps/route', { origin, destination });
    return response.data;
  }
}

export const rideService = new RideService();
export default rideService;
