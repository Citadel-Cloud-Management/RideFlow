import { api } from './api';
import type { Payment, PaginatedResponse } from '../types';

/**
 * Payments API Service
 * Handles all payment and transaction management API calls
 */

export interface PaymentFilters {
  type?: Payment['type'] | 'all';
  status?: Payment['status'] | 'all';
  paymentMethod?: string;
  minAmount?: number;
  maxAmount?: number;
  startDate?: string;
  endDate?: string;
  userId?: string;
  driverId?: string;
  rideId?: string;
  search?: string;
  sortBy?: 'createdAt' | 'amount' | 'type';
  sortOrder?: 'asc' | 'desc';
}

export interface PaymentPagination {
  page?: number;
  limit?: number;
}

export interface TransactionDetails extends Payment {
  user?: {
    id: string;
    name: string;
    email: string;
  };
  driver?: {
    id: string;
    name: string;
    email: string;
  };
  ride?: {
    id: string;
    pickup: string;
    dropoff: string;
  };
  metadata: {
    provider: string;
    providerTransactionId?: string;
    cardLast4?: string;
    cardBrand?: string;
    bankName?: string;
    accountLast4?: string;
  };
  refundDetails?: {
    refundId: string;
    refundedAmount: number;
    refundedAt: string;
    reason: string;
    refundedBy: string;
  };
  timeline: Array<{
    event: string;
    timestamp: string;
    note?: string;
  }>;
}

export interface PaymentStats {
  totalRevenue: number;
  totalRefunds: number;
  netRevenue: number;
  totalTransactions: number;
  averageTransactionValue: number;
  successRate: number;
  byType: Record<Payment['type'], {
    count: number;
    amount: number;
  }>;
  byMethod: Record<string, {
    count: number;
    amount: number;
  }>;
  byStatus: Record<Payment['status'], {
    count: number;
    amount: number;
  }>;
}

export interface PaymentSummary {
  today: {
    revenue: number;
    transactions: number;
  };
  week: {
    revenue: number;
    transactions: number;
  };
  month: {
    revenue: number;
    transactions: number;
  };
  year: {
    revenue: number;
    transactions: number;
  };
}

/**
 * Fetch paginated list of transactions with filters
 * @param filters - Filter options for transactions
 * @param pagination - Pagination parameters
 * @returns Paginated transaction list
 */
export async function getTransactions(
  filters?: PaymentFilters,
  pagination?: PaymentPagination
): Promise<PaginatedResponse<Payment>> {
  const params = {
    ...filters,
    ...pagination,
    type: filters?.type === 'all' ? undefined : filters?.type,
    status: filters?.status === 'all' ? undefined : filters?.status
  };

  const response = await api.get<PaginatedResponse<Payment>>('/admin/payments', { params });
  return response.data;
}

/**
 * Fetch a single transaction by ID with full details
 * @param id - Transaction ID
 * @returns Transaction details
 */
export async function getTransactionById(id: string): Promise<TransactionDetails> {
  const response = await api.get<{ payment: TransactionDetails }>(`/admin/payments/${id}`);
  return response.data.payment;
}

/**
 * Process refund for a transaction
 * @param id - Transaction ID
 * @param amount - Refund amount (optional, defaults to full amount)
 * @param reason - Refund reason
 * @returns Refund details
 */
export async function refundTransaction(
  id: string,
  amount?: number,
  reason?: string
): Promise<{
  refundId: string;
  transactionId: string;
  amount: number;
  status: string;
  processedAt: string;
}> {
  const response = await api.post(`/admin/payments/${id}/refund`, {
    amount,
    reason: reason || 'Admin refund'
  });
  return response.data;
}

/**
 * Retry failed transaction
 * @param id - Transaction ID
 * @returns Updated transaction
 */
export async function retryTransaction(id: string): Promise<Payment> {
  const response = await api.post<{ payment: Payment }>(`/admin/payments/${id}/retry`);
  return response.data.payment;
}

/**
 * Get payment statistics
 * @param filters - Optional filters for stats
 * @returns Payment statistics
 */
export async function getPaymentStats(filters?: {
  startDate?: string;
  endDate?: string;
}): Promise<PaymentStats> {
  const response = await api.get<PaymentStats>('/admin/payments/stats', {
    params: filters
  });
  return response.data;
}

/**
 * Get payment summary for different time periods
 * @returns Payment summary
 */
export async function getPaymentSummary(): Promise<PaymentSummary> {
  const response = await api.get<PaymentSummary>('/admin/payments/summary');
  return response.data;
}

/**
 * Get transactions by type
 * @param type - Transaction type
 * @param pagination - Pagination parameters
 * @returns Paginated transactions of specific type
 */
export async function getTransactionsByType(
  type: Payment['type'],
  pagination?: PaymentPagination
): Promise<PaginatedResponse<Payment>> {
  return getTransactions({ type }, pagination);
}

/**
 * Get failed transactions
 * @param pagination - Pagination parameters
 * @returns Failed transactions
 */
export async function getFailedTransactions(
  pagination?: PaymentPagination
): Promise<PaginatedResponse<Payment>> {
  return getTransactions({ status: 'failed' }, pagination);
}

/**
 * Get pending transactions
 * @param pagination - Pagination parameters
 * @returns Pending transactions
 */
export async function getPendingTransactions(
  pagination?: PaymentPagination
): Promise<PaginatedResponse<Payment>> {
  return getTransactions({ status: 'pending' }, pagination);
}

/**
 * Get refunded transactions
 * @param pagination - Pagination parameters
 * @returns Refunded transactions
 */
export async function getRefundedTransactions(
  pagination?: PaymentPagination
): Promise<PaginatedResponse<Payment>> {
  return getTransactions({ status: 'refunded' }, pagination);
}

/**
 * Get revenue chart data
 * @param period - Time period for chart
 * @param groupBy - Group data by day, week, or month
 * @returns Revenue chart data
 */
export async function getRevenueChartData(
  period: 'week' | 'month' | 'year',
  groupBy: 'day' | 'week' | 'month' = 'day'
): Promise<{
  labels: string[];
  data: number[];
  comparison?: {
    previous: number[];
    percentChange: number;
  };
}> {
  const response = await api.get('/admin/payments/charts/revenue', {
    params: { period, groupBy }
  });
  return response.data;
}

/**
 * Get payment method distribution
 * @returns Distribution of payment methods
 */
export async function getPaymentMethodDistribution(): Promise<Array<{
  method: string;
  count: number;
  amount: number;
  percentage: number;
}>> {
  const response = await api.get('/admin/payments/distribution/methods');
  return response.data.distribution;
}

/**
 * Export transactions to CSV or PDF
 * @param format - Export format
 * @param filters - Optional filters to apply
 * @returns Blob for download
 */
export async function exportTransactions(
  format: 'csv' | 'pdf',
  filters?: PaymentFilters
): Promise<Blob> {
  const response = await api.get('/admin/payments/export', {
    params: { format, ...filters },
    responseType: 'blob'
  });
  return response.data;
}

/**
 * Generate financial report
 * @param startDate - Report start date
 * @param endDate - Report end date
 * @param format - Report format
 * @returns Report blob
 */
export async function generateFinancialReport(
  startDate: string,
  endDate: string,
  format: 'pdf' | 'excel' = 'pdf'
): Promise<Blob> {
  const response = await api.get('/admin/payments/reports/financial', {
    params: { startDate, endDate, format },
    responseType: 'blob'
  });
  return response.data;
}

/**
 * Get payment disputes
 * @param pagination - Pagination parameters
 * @returns Disputed transactions
 */
export async function getPaymentDisputes(
  pagination?: PaymentPagination
): Promise<PaginatedResponse<TransactionDetails>> {
  const response = await api.get<PaginatedResponse<TransactionDetails>>(
    '/admin/payments/disputes',
    { params: pagination }
  );
  return response.data;
}

/**
 * Resolve payment dispute
 * @param paymentId - Payment ID
 * @param resolution - Resolution details
 * @returns Updated transaction
 */
export async function resolvePaymentDispute(
  paymentId: string,
  resolution: {
    decision: 'approve' | 'deny';
    refundAmount?: number;
    notes: string;
  }
): Promise<TransactionDetails> {
  const response = await api.post<{ payment: TransactionDetails }>(
    `/admin/payments/${paymentId}/dispute/resolve`,
    resolution
  );
  return response.data.payment;
}

/**
 * Process bulk refunds
 * @param refunds - Array of refund requests
 * @returns Bulk refund results
 */
export async function processBulkRefunds(
  refunds: Array<{
    transactionId: string;
    amount?: number;
    reason: string;
  }>
): Promise<{
  successful: number;
  failed: number;
  results: Array<{
    transactionId: string;
    success: boolean;
    refundId?: string;
    error?: string;
  }>;
}> {
  const response = await api.post('/admin/payments/bulk-refund', { refunds });
  return response.data;
}

/**
 * Get payout requests from drivers
 * @param status - Payout status filter
 * @param pagination - Pagination parameters
 * @returns Payout requests
 */
export async function getPayoutRequests(
  status: 'pending' | 'approved' | 'rejected' | 'completed' | 'all' = 'all',
  pagination?: PaymentPagination
): Promise<PaginatedResponse<{
  id: string;
  driverId: string;
  driverName: string;
  amount: number;
  status: string;
  requestedAt: string;
  processedAt?: string;
  bankDetails: {
    bankName: string;
    accountNumber: string;
    accountName: string;
  };
}>> {
  const response = await api.get('/admin/payments/payouts', {
    params: {
      status: status === 'all' ? undefined : status,
      ...pagination
    }
  });
  return response.data;
}

/**
 * Process driver payout
 * @param payoutId - Payout request ID
 * @param action - Approve or reject
 * @param notes - Optional notes
 * @returns Updated payout
 */
export async function processPayoutRequest(
  payoutId: string,
  action: 'approve' | 'reject',
  notes?: string
): Promise<{
  id: string;
  status: string;
  transactionId?: string;
}> {
  const response = await api.post(`/admin/payments/payouts/${payoutId}/${action}`, {
    notes
  });
  return response.data;
}

/**
 * Get transaction timeline
 * @param transactionId - Transaction ID
 * @returns Timeline of transaction events
 */
export async function getTransactionTimeline(transactionId: string): Promise<Array<{
  event: string;
  timestamp: string;
  actor?: string;
  details?: Record<string, any>;
}>> {
  const response = await api.get(`/admin/payments/${transactionId}/timeline`);
  return response.data.timeline;
}
