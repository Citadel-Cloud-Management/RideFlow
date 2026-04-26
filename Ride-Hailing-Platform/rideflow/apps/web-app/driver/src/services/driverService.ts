import api from './api';

// =============================================================================
// Types
// =============================================================================

export interface Location {
  lat: number;
  lng: number;
  address?: string;
}

export interface RideRequest {
  id: string;
  riderId: string;
  riderName: string;
  riderRating: number;
  riderPhone: string;
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  vehicleType: string;
  estimatedFare: number;
  estimatedDistance: number;
  estimatedDuration: number;
  paymentMethod: string;
  expiresAt: string;
}

export interface ActiveRide {
  id: string;
  status: 'accepted' | 'arriving' | 'arrived' | 'in_progress';
  riderId: string;
  riderName: string;
  riderRating: number;
  riderPhone: string;
  pickup: Location;
  dropoff: Location;
  pickupAddress: string;
  dropoffAddress: string;
  estimatedFare: number;
  actualFare?: number;
  estimatedDistance: number;
  estimatedDuration: number;
  paymentMethod: string;
  acceptedAt: string;
  arrivedAt?: string;
  startedAt?: string;
}

export interface CompletedRide {
  id: string;
  riderName: string;
  pickupAddress: string;
  dropoffAddress: string;
  fare: number;
  tip: number;
  distance: number;
  duration: number;
  rating?: number;
  review?: string;
  completedAt: string;
}

export interface EarningsSummary {
  today: number;
  thisWeek: number;
  thisMonth: number;
  totalRides: number;
  avgRating: number;
  acceptanceRate: number;
  cancellationRate: number;
  onlineHours: number;
}

export interface EarningsDetail {
  date: string;
  rides: number;
  earnings: number;
  tips: number;
  bonuses: number;
  deductions: number;
  netEarnings: number;
}

export interface Document {
  type: 'license' | 'insurance' | 'registration' | 'background' | 'profile_photo';
  status: 'pending' | 'approved' | 'rejected' | 'missing';
  url?: string;
  expiresAt?: string;
  rejectionReason?: string;
  uploadedAt?: string;
}

export interface Vehicle {
  id: string;
  make: string;
  model: string;
  year: number;
  color: string;
  licensePlate: string;
  type: 'economy' | 'comfort' | 'premium' | 'suv' | 'xl';
}

// =============================================================================
// Driver Service
// =============================================================================

class DriverService {
  // =========================================================================
  // Status Management
  // =========================================================================

  /**
   * Go online (start accepting rides)
   */
  async goOnline(): Promise<void> {
    await api.post('/drivers/status/online');
  }

  /**
   * Go offline (stop accepting rides)
   */
  async goOffline(): Promise<void> {
    await api.post('/drivers/status/offline');
  }

  /**
   * Update current location
   */
  async updateLocation(location: Location): Promise<void> {
    await api.post('/drivers/location', location);
  }

  /**
   * Get current status
   */
  async getStatus(): Promise<{
    isOnline: boolean;
    hasActiveRide: boolean;
    activeRideId?: string;
    lastLocation?: Location;
  }> {
    const response = await api.get('/drivers/status');
    return response.data;
  }

  // =========================================================================
  // Ride Management
  // =========================================================================

  /**
   * Get pending ride requests
   */
  async getPendingRequests(): Promise<RideRequest[]> {
    const response = await api.get('/drivers/rides/pending');
    return response.data.requests || response.data || [];
  }

  /**
   * Accept a ride request
   */
  async acceptRide(rideId: string): Promise<ActiveRide> {
    const response = await api.post(`/drivers/rides/${rideId}/accept`);
    return response.data.ride || response.data;
  }

  /**
   * Decline a ride request
   */
  async declineRide(rideId: string, reason?: string): Promise<void> {
    await api.post(`/drivers/rides/${rideId}/decline`, { reason });
  }

  /**
   * Mark arrived at pickup
   */
  async arrivedAtPickup(rideId: string): Promise<void> {
    await api.post(`/drivers/rides/${rideId}/arrived`);
  }

  /**
   * Start the ride
   */
  async startRide(rideId: string): Promise<void> {
    await api.post(`/drivers/rides/${rideId}/start`);
  }

  /**
   * Complete the ride
   */
  async completeRide(rideId: string): Promise<CompletedRide> {
    const response = await api.post(`/drivers/rides/${rideId}/complete`);
    return response.data.ride || response.data;
  }

  /**
   * Cancel the ride
   */
  async cancelRide(rideId: string, reason: string): Promise<void> {
    await api.post(`/drivers/rides/${rideId}/cancel`, { reason });
  }

  /**
   * Get current active ride
   */
  async getActiveRide(): Promise<ActiveRide | null> {
    try {
      const response = await api.get('/drivers/rides/active');
      return response.data.ride || response.data || null;
    } catch (error: any) {
      if (error.response?.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Rate the rider
   */
  async rateRider(rideId: string, rating: number, review?: string): Promise<void> {
    await api.post(`/drivers/rides/${rideId}/rate`, { rating, review });
  }

  // =========================================================================
  // Ride History
  // =========================================================================

  /**
   * Get ride history
   */
  async getRideHistory(params?: {
    page?: number;
    limit?: number;
    startDate?: string;
    endDate?: string;
  }): Promise<{
    rides: CompletedRide[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const response = await api.get('/drivers/rides/history', { params });
    return response.data;
  }

  /**
   * Get ride details
   */
  async getRideDetails(rideId: string): Promise<CompletedRide & {
    route?: any;
    timeline: Array<{ event: string; timestamp: string }>;
  }> {
    const response = await api.get(`/drivers/rides/${rideId}`);
    return response.data.ride || response.data;
  }

  // =========================================================================
  // Earnings
  // =========================================================================

  /**
   * Get earnings summary
   */
  async getEarningsSummary(): Promise<EarningsSummary> {
    const response = await api.get('/drivers/earnings/summary');
    return response.data;
  }

  /**
   * Get detailed earnings by date range
   */
  async getEarningsDetails(params: {
    startDate: string;
    endDate: string;
    groupBy?: 'day' | 'week';
  }): Promise<EarningsDetail[]> {
    const response = await api.get('/drivers/earnings/details', { params });
    return response.data.earnings || response.data || [];
  }

  /**
   * Get today's earnings breakdown
   */
  async getTodayEarnings(): Promise<{
    total: number;
    rides: number;
    tips: number;
    bonuses: number;
    hourlyBreakdown: Array<{ hour: number; amount: number }>;
  }> {
    const response = await api.get('/drivers/earnings/today');
    return response.data;
  }

  /**
   * Request payout
   */
  async requestPayout(params: {
    amount: number;
    payoutMethod: string;
  }): Promise<{ payoutId: string; estimatedArrival: string }> {
    const response = await api.post('/drivers/earnings/payout', params);
    return response.data;
  }

  // =========================================================================
  // Documents
  // =========================================================================

  /**
   * Get document status
   */
  async getDocuments(): Promise<Document[]> {
    const response = await api.get('/drivers/documents');
    return response.data.documents || response.data || [];
  }

  /**
   * Upload a document
   */
  async uploadDocument(type: Document['type'], file: File): Promise<Document> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', type);

    const response = await api.post('/drivers/documents', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data.document || response.data;
  }

  /**
   * Delete a document
   */
  async deleteDocument(documentId: string): Promise<void> {
    await api.delete(`/drivers/documents/${documentId}`);
  }

  // =========================================================================
  // Vehicle
  // =========================================================================

  /**
   * Get vehicle info
   */
  async getVehicle(): Promise<Vehicle | null> {
    try {
      const response = await api.get('/drivers/vehicle');
      return response.data.vehicle || response.data || null;
    } catch (error: any) {
      if (error.response?.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Update vehicle info
   */
  async updateVehicle(vehicle: Partial<Vehicle>): Promise<Vehicle> {
    const response = await api.put('/drivers/vehicle', vehicle);
    return response.data.vehicle || response.data;
  }

  // =========================================================================
  // Profile & Settings
  // =========================================================================

  /**
   * Get driver profile
   */
  async getProfile(): Promise<{
    id: string;
    email: string;
    phone: string;
    firstName: string;
    lastName: string;
    rating: number;
    totalRides: number;
    verificationStatus: string;
    profilePhotoUrl?: string;
  }> {
    const response = await api.get('/drivers/profile');
    return response.data.profile || response.data;
  }

  /**
   * Update driver profile
   */
  async updateProfile(updates: {
    firstName?: string;
    lastName?: string;
    phone?: string;
  }): Promise<void> {
    await api.put('/drivers/profile', updates);
  }

  /**
   * Update profile photo
   */
  async updateProfilePhoto(file: File): Promise<{ url: string }> {
    const formData = new FormData();
    formData.append('photo', file);

    const response = await api.post('/drivers/profile/photo', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  }

  /**
   * Get notification preferences
   */
  async getNotificationPreferences(): Promise<{
    rideRequests: boolean;
    earnings: boolean;
    promotions: boolean;
    news: boolean;
  }> {
    const response = await api.get('/drivers/preferences/notifications');
    return response.data;
  }

  /**
   * Update notification preferences
   */
  async updateNotificationPreferences(prefs: Record<string, boolean>): Promise<void> {
    await api.put('/drivers/preferences/notifications', prefs);
  }
}

export const driverService = new DriverService();
export default driverService;
