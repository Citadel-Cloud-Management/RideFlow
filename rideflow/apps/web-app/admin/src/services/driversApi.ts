import { api } from './api';
import type { Driver, Ride, PaginatedResponse } from '../types';

/**
 * Drivers API Service
 * Handles all driver management API calls
 */

export interface DriverFilters {
  status?: 'active' | 'suspended' | 'pending' | 'rejected' | 'all';
  documentsStatus?: 'approved' | 'pending' | 'rejected' | 'incomplete' | 'all';
  isOnline?: boolean;
  minRating?: number;
  minRides?: number;
  vehicleType?: string;
  search?: string;
  sortBy?: 'createdAt' | 'totalRides' | 'rating' | 'totalEarnings' | 'firstName';
  sortOrder?: 'asc' | 'desc';
}

export interface DriverPagination {
  page?: number;
  limit?: number;
}

export interface DriverDocument {
  id: string;
  type: 'license' | 'insurance' | 'registration' | 'vehicle_inspection' | 'background_check';
  status: 'pending' | 'approved' | 'rejected';
  url: string;
  uploadedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  expiryDate?: string;
}

export interface DriverDetails extends Driver {
  walletBalance: number;
  lastActiveAt?: string;
  address?: string;
  dateOfBirth?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  licenseNumber?: string;
  licenseExpiryDate?: string;
  documents: DriverDocument[];
  vehicleDetails: {
    make: string;
    model: string;
    year: number;
    color: string;
    licensePlate: string;
    vehicleType: string;
    vin?: string;
    insuranceNumber?: string;
    insuranceExpiry?: string;
    registrationNumber?: string;
    registrationExpiry?: string;
  };
  bankDetails?: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    verified: boolean;
  };
  recentRides: Ride[];
  earnings: {
    today: number;
    week: number;
    month: number;
    total: number;
  };
}

export interface DriverStats {
  totalEarnings: number;
  completedRides: number;
  cancelledRides: number;
  acceptanceRate: number;
  cancellationRate: number;
  averageRating: number;
  onlineHours: number;
  earningsBreakdown: {
    fares: number;
    tips: number;
    bonuses: number;
    deductions: number;
  };
}

/**
 * Fetch paginated list of drivers with filters
 * @param filters - Filter options for drivers
 * @param pagination - Pagination parameters
 * @returns Paginated driver list
 */
export async function getDrivers(
  filters?: DriverFilters,
  pagination?: DriverPagination
): Promise<PaginatedResponse<Driver>> {
  const params = {
    ...filters,
    ...pagination,
    status: filters?.status === 'all' ? undefined : filters?.status,
    documentsStatus: filters?.documentsStatus === 'all' ? undefined : filters?.documentsStatus
  };

  const response = await api.get<PaginatedResponse<Driver>>('/admin/drivers', { params });
  return response.data;
}

/**
 * Fetch a single driver by ID with full details
 * @param id - Driver ID
 * @returns Driver details with documents and vehicle info
 */
export async function getDriverById(id: string): Promise<DriverDetails> {
  const response = await api.get<{ driver: DriverDetails }>(`/admin/drivers/${id}`);
  return response.data.driver;
}

/**
 * Approve driver application
 * @param id - Driver ID
 * @param message - Optional approval message
 * @returns Updated driver
 */
export async function approveDriver(id: string, message?: string): Promise<Driver> {
  const response = await api.post<{ driver: Driver }>(`/admin/drivers/${id}/approve`, {
    message
  });
  return response.data.driver;
}

/**
 * Reject driver application
 * @param id - Driver ID
 * @param reason - Reason for rejection
 * @returns Updated driver
 */
export async function rejectDriver(id: string, reason: string): Promise<Driver> {
  const response = await api.post<{ driver: Driver }>(`/admin/drivers/${id}/reject`, {
    reason
  });
  return response.data.driver;
}

/**
 * Suspend driver account
 * @param id - Driver ID
 * @param reason - Reason for suspension
 * @param duration - Optional suspension duration in days
 * @returns Updated driver
 */
export async function suspendDriver(
  id: string,
  reason: string,
  duration?: number
): Promise<Driver> {
  const response = await api.post<{ driver: Driver }>(`/admin/drivers/${id}/suspend`, {
    reason,
    duration
  });
  return response.data.driver;
}

/**
 * Reactivate suspended driver
 * @param id - Driver ID
 * @param message - Optional reactivation message
 * @returns Updated driver
 */
export async function reactivateDriver(id: string, message?: string): Promise<Driver> {
  const response = await api.post<{ driver: Driver }>(`/admin/drivers/${id}/reactivate`, {
    message
  });
  return response.data.driver;
}

/**
 * Update driver status
 * @param id - Driver ID
 * @param status - New status
 * @returns Updated driver
 */
export async function updateDriverStatus(
  id: string,
  status: 'active' | 'suspended' | 'pending' | 'rejected'
): Promise<Driver> {
  const response = await api.patch<{ driver: Driver }>(`/admin/drivers/${id}/status`, {
    status
  });
  return response.data.driver;
}

/**
 * Approve or reject a driver document
 * @param driverId - Driver ID
 * @param documentId - Document ID
 * @param status - Approval status
 * @param reason - Optional rejection reason
 * @returns Updated document
 */
export async function updateDocumentStatus(
  driverId: string,
  documentId: string,
  status: 'approved' | 'rejected',
  reason?: string
): Promise<DriverDocument> {
  const response = await api.patch<{ document: DriverDocument }>(
    `/admin/drivers/${driverId}/documents/${documentId}`,
    { status, reason }
  );
  return response.data.document;
}

/**
 * Get driver statistics and analytics
 * @param id - Driver ID
 * @param period - Time period for stats
 * @returns Driver statistics
 */
export async function getDriverStats(
  id: string,
  period?: 'today' | 'week' | 'month' | 'year'
): Promise<DriverStats> {
  const response = await api.get<DriverStats>(`/admin/drivers/${id}/stats`, {
    params: { period }
  });
  return response.data;
}

/**
 * Get driver's ride history
 * @param id - Driver ID
 * @param pagination - Pagination parameters
 * @returns Paginated ride history
 */
export async function getDriverRides(
  id: string,
  pagination?: DriverPagination
): Promise<PaginatedResponse<Ride>> {
  const response = await api.get<PaginatedResponse<Ride>>(
    `/admin/drivers/${id}/rides`,
    { params: pagination }
  );
  return response.data;
}

/**
 * Get driver earnings report
 * @param id - Driver ID
 * @param startDate - Start date for report
 * @param endDate - End date for report
 * @returns Earnings breakdown
 */
export async function getDriverEarnings(
  id: string,
  startDate?: string,
  endDate?: string
): Promise<{
  total: number;
  breakdown: Array<{
    date: string;
    earnings: number;
    rides: number;
  }>;
}> {
  const response = await api.get(`/admin/drivers/${id}/earnings`, {
    params: { startDate, endDate }
  });
  return response.data;
}

/**
 * Update driver wallet balance
 * @param id - Driver ID
 * @param amount - Amount to add (positive) or deduct (negative)
 * @param reason - Reason for adjustment
 * @returns Updated wallet balance
 */
export async function adjustDriverWallet(
  id: string,
  amount: number,
  reason: string
): Promise<{ balance: number }> {
  const response = await api.post<{ balance: number }>(
    `/admin/drivers/${id}/wallet/adjust`,
    { amount, reason }
  );
  return response.data;
}

/**
 * Process driver payout
 * @param id - Driver ID
 * @param amount - Payout amount
 * @returns Payout details
 */
export async function processDriverPayout(
  id: string,
  amount: number
): Promise<{
  transactionId: string;
  amount: number;
  status: string;
}> {
  const response = await api.post(`/admin/drivers/${id}/payout`, { amount });
  return response.data;
}

/**
 * Send notification to driver
 * @param id - Driver ID
 * @param notification - Notification details
 * @returns Success status
 */
export async function sendDriverNotification(
  id: string,
  notification: {
    title: string;
    message: string;
    type: 'info' | 'warning' | 'success' | 'error';
  }
): Promise<void> {
  await api.post(`/admin/drivers/${id}/notify`, notification);
}

/**
 * Export drivers data to CSV or PDF
 * @param format - Export format
 * @param filters - Optional filters to apply
 * @returns Blob for download
 */
export async function exportDrivers(
  format: 'csv' | 'pdf',
  filters?: DriverFilters
): Promise<Blob> {
  const response = await api.get('/admin/drivers/export', {
    params: { format, ...filters },
    responseType: 'blob'
  });
  return response.data;
}

/**
 * Get driver performance metrics
 * @param id - Driver ID
 * @returns Performance metrics
 */
export async function getDriverPerformance(id: string): Promise<{
  efficiency: number;
  reliability: number;
  customerSatisfaction: number;
  earnings: number;
  rank: number;
  totalDrivers: number;
}> {
  const response = await api.get(`/admin/drivers/${id}/performance`);
  return response.data;
}

/**
 * Get drivers pending verification
 * @param pagination - Pagination parameters
 * @returns List of drivers awaiting approval
 */
export async function getPendingDrivers(
  pagination?: DriverPagination
): Promise<PaginatedResponse<Driver>> {
  return getDrivers({ status: 'pending' }, pagination);
}
