import { api } from './api';
import type { DashboardStats } from '../types';

/**
 * Dashboard API Service
 * Handles all dashboard-related API calls
 */

export interface PeriodStats extends DashboardStats {
  period: string;
  startDate: string;
  endDate: string;
}

export interface RecentActivity {
  id: string;
  type: 'user' | 'driver' | 'ride' | 'payment';
  action: string;
  user: string;
  time: string;
  metadata?: Record<string, any>;
}

export interface ChartData {
  labels: string[];
  revenue: number[];
  rides: {
    completed: number[];
    cancelled: number[];
  };
}

/**
 * Fetch real-time dashboard statistics
 * @returns Dashboard statistics including users, drivers, rides, and revenue
 */
export async function getDashboardStats(): Promise<DashboardStats> {
  const response = await api.get<DashboardStats>('/admin/dashboard/stats');
  return response.data;
}

/**
 * Fetch statistics for a specific time period
 * @param period - Time period: 'today', 'week', 'month', 'year', or custom date range
 * @param startDate - Optional start date for custom period
 * @param endDate - Optional end date for custom period
 * @returns Period-specific statistics
 */
export async function getPeriodStats(
  period: 'today' | 'week' | 'month' | 'year' | 'custom',
  startDate?: string,
  endDate?: string
): Promise<PeriodStats> {
  const params: Record<string, string> = { period };

  if (period === 'custom' && startDate && endDate) {
    params.startDate = startDate;
    params.endDate = endDate;
  }

  const response = await api.get<PeriodStats>('/admin/dashboard/stats/period', { params });
  return response.data;
}

/**
 * Fetch recent activity for the dashboard
 * @param limit - Maximum number of activities to fetch (default: 10)
 * @returns Array of recent activities
 */
export async function getRecentActivity(limit = 10): Promise<RecentActivity[]> {
  const response = await api.get<{ activities: RecentActivity[] }>(
    '/admin/dashboard/activity',
    { params: { limit } }
  );
  return response.data.activities;
}

/**
 * Fetch chart data for revenue and rides visualization
 * @param period - Time period for chart data: 'week', 'month', 'year'
 * @returns Chart data with labels and values
 */
export async function getChartData(period: 'week' | 'month' | 'year' = 'week'): Promise<ChartData> {
  const response = await api.get<ChartData>('/admin/dashboard/charts', {
    params: { period }
  });
  return response.data;
}

/**
 * Fetch live metrics (updates every few seconds)
 * @returns Real-time active rides and online drivers count
 */
export async function getLiveMetrics(): Promise<{
  activeRides: number;
  onlineDrivers: number;
  activeUsers: number;
}> {
  const response = await api.get('/admin/dashboard/live');
  return response.data;
}

/**
 * Export dashboard data as CSV or PDF
 * @param format - Export format: 'csv' or 'pdf'
 * @param period - Time period for export
 * @returns Blob for download
 */
export async function exportDashboardData(
  format: 'csv' | 'pdf',
  period: 'today' | 'week' | 'month' | 'year'
): Promise<Blob> {
  const response = await api.get('/admin/dashboard/export', {
    params: { format, period },
    responseType: 'blob'
  });
  return response.data;
}
