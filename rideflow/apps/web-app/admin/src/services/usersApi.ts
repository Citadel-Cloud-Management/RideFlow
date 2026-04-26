import { api } from './api';
import type { User, Ride, Payment, PaginatedResponse } from '../types';

/**
 * Users API Service
 * Handles all user management API calls
 */

export interface UserFilters {
  status?: 'active' | 'suspended' | 'banned' | 'all';
  minRating?: number;
  minRides?: number;
  search?: string;
  sortBy?: 'createdAt' | 'totalRides' | 'rating' | 'firstName';
  sortOrder?: 'asc' | 'desc';
}

export interface UserPagination {
  page?: number;
  limit?: number;
}

export interface UserDetails extends User {
  walletBalance: number;
  lastActiveAt?: string;
  address?: string;
  dateOfBirth?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  recentRides: Ride[];
  recentTransactions: Payment[];
}

export interface UserStats {
  totalSpent: number;
  completedRides: number;
  cancelledRides: number;
  averageRating: number;
  favoriteLocations: Array<{
    address: string;
    count: number;
  }>;
}

/**
 * Fetch paginated list of users with filters
 * @param filters - Filter options for users
 * @param pagination - Pagination parameters
 * @returns Paginated user list
 */
export async function getUsers(
  filters?: UserFilters,
  pagination?: UserPagination
): Promise<PaginatedResponse<User>> {
  const params = {
    ...filters,
    ...pagination,
    status: filters?.status === 'all' ? undefined : filters?.status
  };

  const response = await api.get<PaginatedResponse<User>>('/admin/users', { params });
  return response.data;
}

/**
 * Fetch a single user by ID with full details
 * @param id - User ID
 * @returns User details with additional information
 */
export async function getUserById(id: string): Promise<UserDetails> {
  const response = await api.get<{ user: UserDetails }>(`/admin/users/${id}`);
  return response.data.user;
}

/**
 * Update user status (activate, suspend, or ban)
 * @param id - User ID
 * @param status - New status
 * @param reason - Optional reason for status change
 * @returns Updated user
 */
export async function updateUserStatus(
  id: string,
  status: 'active' | 'suspended' | 'banned',
  reason?: string
): Promise<User> {
  const response = await api.patch<{ user: User }>(`/admin/users/${id}/status`, {
    status,
    reason
  });
  return response.data.user;
}

/**
 * Get user statistics and analytics
 * @param id - User ID
 * @returns User statistics
 */
export async function getUserStats(id: string): Promise<UserStats> {
  const response = await api.get<UserStats>(`/admin/users/${id}/stats`);
  return response.data;
}

/**
 * Get user's ride history
 * @param id - User ID
 * @param pagination - Pagination parameters
 * @returns Paginated ride history
 */
export async function getUserRides(
  id: string,
  pagination?: UserPagination
): Promise<PaginatedResponse<Ride>> {
  const response = await api.get<PaginatedResponse<Ride>>(
    `/admin/users/${id}/rides`,
    { params: pagination }
  );
  return response.data;
}

/**
 * Get user's transaction history
 * @param id - User ID
 * @param pagination - Pagination parameters
 * @returns Paginated transaction history
 */
export async function getUserTransactions(
  id: string,
  pagination?: UserPagination
): Promise<PaginatedResponse<Payment>> {
  const response = await api.get<PaginatedResponse<Payment>>(
    `/admin/users/${id}/transactions`,
    { params: pagination }
  );
  return response.data;
}

/**
 * Update user wallet balance
 * @param id - User ID
 * @param amount - Amount to add (positive) or deduct (negative)
 * @param reason - Reason for adjustment
 * @returns Updated wallet balance
 */
export async function adjustUserWallet(
  id: string,
  amount: number,
  reason: string
): Promise<{ balance: number }> {
  const response = await api.post<{ balance: number }>(
    `/admin/users/${id}/wallet/adjust`,
    { amount, reason }
  );
  return response.data;
}

/**
 * Send notification to user
 * @param id - User ID
 * @param notification - Notification details
 * @returns Success status
 */
export async function sendUserNotification(
  id: string,
  notification: {
    title: string;
    message: string;
    type: 'info' | 'warning' | 'success' | 'error';
  }
): Promise<void> {
  await api.post(`/admin/users/${id}/notify`, notification);
}

/**
 * Export users data to CSV or PDF
 * @param format - Export format
 * @param filters - Optional filters to apply
 * @returns Blob for download
 */
export async function exportUsers(
  format: 'csv' | 'pdf',
  filters?: UserFilters
): Promise<Blob> {
  const response = await api.get('/admin/users/export', {
    params: { format, ...filters },
    responseType: 'blob'
  });
  return response.data;
}

/**
 * Delete user account (soft delete)
 * @param id - User ID
 * @param reason - Reason for deletion
 * @returns Success status
 */
export async function deleteUser(id: string, reason: string): Promise<void> {
  await api.delete(`/admin/users/${id}`, {
    data: { reason }
  });
}

/**
 * Restore deleted user account
 * @param id - User ID
 * @returns Restored user
 */
export async function restoreUser(id: string): Promise<User> {
  const response = await api.post<{ user: User }>(`/admin/users/${id}/restore`);
  return response.data.user;
}
