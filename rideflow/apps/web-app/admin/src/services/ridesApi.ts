import { api } from './api';
import type { Ride, User, Driver, PaginatedResponse } from '../types';

/**
 * Rides API Service
 * Handles all ride management API calls
 */

export interface RideFilters {
  status?: Ride['status'] | 'all';
  vehicleType?: string;
  paymentMethod?: string;
  minFare?: number;
  maxFare?: number;
  startDate?: string;
  endDate?: string;
  riderId?: string;
  driverId?: string;
  search?: string;
  sortBy?: 'createdAt' | 'fare' | 'distance' | 'duration';
  sortOrder?: 'asc' | 'desc';
}

export interface RidePagination {
  page?: number;
  limit?: number;
}

export interface RideTimeline {
  event: 'created' | 'accepted' | 'arriving' | 'arrived' | 'started' | 'completed' | 'cancelled';
  timestamp: string;
  location?: {
    lat: number;
    lng: number;
  };
  note?: string;
}

export interface RideDetails extends Ride {
  rider: User;
  driver?: Driver;
  timeline: RideTimeline[];
  route?: {
    coordinates: Array<{ lat: number; lng: number }>;
    polyline?: string;
  };
  pricing: {
    baseFare: number;
    distanceFare: number;
    timeFare: number;
    surgeFare?: number;
    discount?: number;
    totalFare: number;
    platformFee: number;
    driverEarnings: number;
  };
  cancellation?: {
    cancelledBy: 'rider' | 'driver' | 'admin';
    reason: string;
    timestamp: string;
    fee?: number;
  };
  rating?: {
    riderToDriver?: number;
    driverToRider?: number;
    riderComment?: string;
    driverComment?: string;
  };
}

export interface RideStats {
  total: number;
  completed: number;
  cancelled: number;
  inProgress: number;
  totalRevenue: number;
  averageFare: number;
  averageDistance: number;
  averageDuration: number;
  cancellationRate: number;
}

/**
 * Fetch paginated list of rides with filters
 * @param filters - Filter options for rides
 * @param pagination - Pagination parameters
 * @returns Paginated ride list
 */
export async function getRides(
  filters?: RideFilters,
  pagination?: RidePagination
): Promise<PaginatedResponse<Ride>> {
  const params = {
    ...filters,
    ...pagination,
    status: filters?.status === 'all' ? undefined : filters?.status
  };

  const response = await api.get<PaginatedResponse<Ride>>('/admin/rides', { params });
  return response.data;
}

/**
 * Fetch a single ride by ID with full details
 * @param id - Ride ID
 * @returns Ride details with timeline, pricing, and participants
 */
export async function getRideById(id: string): Promise<RideDetails> {
  const response = await api.get<{ ride: RideDetails }>(`/admin/rides/${id}`);
  return response.data.ride;
}

/**
 * Get real-time ride location
 * @param id - Ride ID
 * @returns Current location of the ride
 */
export async function getRideLocation(id: string): Promise<{
  driverLocation: { lat: number; lng: number };
  eta: number;
  distanceRemaining: number;
}> {
  const response = await api.get(`/admin/rides/${id}/location`);
  return response.data;
}

/**
 * Cancel a ride (admin override)
 * @param id - Ride ID
 * @param reason - Cancellation reason
 * @returns Updated ride
 */
export async function cancelRide(id: string, reason: string): Promise<Ride> {
  const response = await api.post<{ ride: Ride }>(`/admin/rides/${id}/cancel`, {
    reason
  });
  return response.data.ride;
}

/**
 * Issue refund for a ride
 * @param id - Ride ID
 * @param amount - Refund amount (optional, defaults to full fare)
 * @param reason - Refund reason
 * @returns Refund details
 */
export async function refundRide(
  id: string,
  amount: number | undefined,
  reason: string
): Promise<{
  refundId: string;
  amount: number;
  status: string;
}> {
  const response = await api.post(`/admin/rides/${id}/refund`, {
    amount,
    reason
  });
  return response.data;
}

/**
 * Reassign ride to a different driver
 * @param id - Ride ID
 * @param driverId - New driver ID
 * @param reason - Reason for reassignment
 * @returns Updated ride
 */
export async function reassignRide(
  id: string,
  driverId: string,
  reason: string
): Promise<Ride> {
  const response = await api.post<{ ride: Ride }>(`/admin/rides/${id}/reassign`, {
    driverId,
    reason
  });
  return response.data.ride;
}

/**
 * Get ride statistics
 * @param filters - Optional filters for stats
 * @returns Ride statistics
 */
export async function getRideStats(filters?: {
  startDate?: string;
  endDate?: string;
  vehicleType?: string;
}): Promise<RideStats> {
  const response = await api.get<RideStats>('/admin/rides/stats', {
    params: filters
  });
  return response.data;
}

/**
 * Get rides by status
 * @param status - Ride status
 * @param pagination - Pagination parameters
 * @returns Paginated rides with specific status
 */
export async function getRidesByStatus(
  status: Ride['status'],
  pagination?: RidePagination
): Promise<PaginatedResponse<Ride>> {
  return getRides({ status }, pagination);
}

/**
 * Get active rides (in progress)
 * @param pagination - Pagination parameters
 * @returns Currently active rides
 */
export async function getActiveRides(
  pagination?: RidePagination
): Promise<PaginatedResponse<Ride>> {
  return getRides({ status: 'in_progress' }, pagination);
}

/**
 * Get rides within a geographic area
 * @param bounds - Geographic boundaries
 * @param pagination - Pagination parameters
 * @returns Rides within the specified area
 */
export async function getRidesInArea(
  bounds: {
    northeast: { lat: number; lng: number };
    southwest: { lat: number; lng: number };
  },
  pagination?: RidePagination
): Promise<PaginatedResponse<Ride>> {
  const response = await api.get<PaginatedResponse<Ride>>('/admin/rides/area', {
    params: {
      neLat: bounds.northeast.lat,
      neLng: bounds.northeast.lng,
      swLat: bounds.southwest.lat,
      swLng: bounds.southwest.lng,
      ...pagination
    }
  });
  return response.data;
}

/**
 * Get ride heatmap data for visualization
 * @param filters - Time and area filters
 * @returns Heatmap coordinates and intensity
 */
export async function getRideHeatmap(filters?: {
  startDate?: string;
  endDate?: string;
}): Promise<Array<{
  location: { lat: number; lng: number };
  weight: number;
}>> {
  const response = await api.get('/admin/rides/heatmap', {
    params: filters
  });
  return response.data.points;
}

/**
 * Export rides data to CSV or PDF
 * @param format - Export format
 * @param filters - Optional filters to apply
 * @returns Blob for download
 */
export async function exportRides(
  format: 'csv' | 'pdf',
  filters?: RideFilters
): Promise<Blob> {
  const response = await api.get('/admin/rides/export', {
    params: { format, ...filters },
    responseType: 'blob'
  });
  return response.data;
}

/**
 * Get ride disputes
 * @param pagination - Pagination parameters
 * @returns Rides with disputes
 */
export async function getRideDisputes(
  pagination?: RidePagination
): Promise<PaginatedResponse<RideDetails>> {
  const response = await api.get<PaginatedResponse<RideDetails>>('/admin/rides/disputes', {
    params: pagination
  });
  return response.data;
}

/**
 * Resolve ride dispute
 * @param rideId - Ride ID
 * @param resolution - Resolution details
 * @returns Updated ride
 */
export async function resolveRideDispute(
  rideId: string,
  resolution: {
    ruling: 'favor_rider' | 'favor_driver' | 'split';
    refundAmount?: number;
    compensationAmount?: number;
    notes: string;
  }
): Promise<RideDetails> {
  const response = await api.post<{ ride: RideDetails }>(
    `/admin/rides/${rideId}/dispute/resolve`,
    resolution
  );
  return response.data.ride;
}

/**
 * Add note to ride
 * @param rideId - Ride ID
 * @param note - Admin note
 * @returns Updated ride
 */
export async function addRideNote(rideId: string, note: string): Promise<Ride> {
  const response = await api.post<{ ride: Ride }>(`/admin/rides/${rideId}/notes`, {
    note
  });
  return response.data.ride;
}

/**
 * Get popular routes
 * @param limit - Number of routes to return
 * @returns Most popular routes
 */
export async function getPopularRoutes(limit = 10): Promise<Array<{
  pickup: string;
  dropoff: string;
  count: number;
  averageFare: number;
  averageDuration: number;
}>> {
  const response = await api.get('/admin/rides/popular-routes', {
    params: { limit }
  });
  return response.data.routes;
}
