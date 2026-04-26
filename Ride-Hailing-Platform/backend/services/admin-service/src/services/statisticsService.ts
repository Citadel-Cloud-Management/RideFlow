/**
 * Statistics Service
 * Aggregates real statistics from all microservices
 */

import axios, { AxiosInstance } from 'axios';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { getRedis } from '../database/redis';

// Cache TTL in seconds
const STATS_CACHE_TTL = 300; // 5 minutes
const PERIOD_STATS_CACHE_TTL = 3600; // 1 hour

export interface DashboardStats {
  totalUsers: number;
  activeUsers: number;
  newUsersToday: number;
  newUsersThisWeek: number;
  newUsersThisMonth: number;
  totalDrivers: number;
  onlineDrivers: number;
  pendingDriverApprovals: number;
  verifiedDrivers: number;
  totalRides: number;
  activeRides: number;
  completedRidesToday: number;
  cancelledRidesToday: number;
  totalRevenue: number;
  revenueToday: number;
  revenueThisWeek: number;
  revenueThisMonth: number;
  averageRating: number;
  openTickets: number;
  totalSubscriptions: number;
  activeSubscriptions: number;
  totalLoyaltyPoints: number;
  lastUpdated: Date;
}

export interface PeriodStats {
  period: string;
  rides: number;
  completedRides: number;
  cancelledRides: number;
  revenue: number;
  newUsers: number;
  newDrivers: number;
  averageRideDistance: number;
  averageRideDuration: number;
  averageRating: number;
}

export interface ServiceStats {
  service: string;
  status: 'healthy' | 'degraded' | 'down';
  responseTime: number;
  lastCheck: Date;
  metrics?: Record<string, number>;
}

// Service clients
function createClient(baseURL: string): AxiosInstance {
  return axios.create({
    baseURL,
    timeout: 5000,
    headers: {
      'X-Service-Name': 'admin-service',
      'X-Internal-Request': 'true',
    },
  });
}

const clients = {
  user: createClient(config.services.user),
  driver: createClient(config.services.driver),
  ride: createClient(config.services.ride),
  payment: createClient(config.services.payment),
  subscription: createClient(config.services.subscription),
  loyalty: createClient(config.services.loyalty),
  notification: createClient(config.services.notification || 'http://localhost:3004'),
  analytics: createClient(config.services.analytics || 'http://localhost:3014'),
};

class StatisticsService {
  private redis = getRedis();

  /**
   * Get comprehensive dashboard statistics
   */
  async getDashboardStats(forceRefresh = false): Promise<DashboardStats> {
    const cacheKey = 'admin:dashboard:stats';

    // Check cache
    if (!forceRefresh) {
      const cached = await this.redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    }

    // Fetch stats from all services in parallel
    const [
      userStats,
      driverStats,
      rideStats,
      paymentStats,
      subscriptionStats,
      loyaltyStats,
      ticketStats,
    ] = await Promise.all([
      this.fetchUserStats(),
      this.fetchDriverStats(),
      this.fetchRideStats(),
      this.fetchPaymentStats(),
      this.fetchSubscriptionStats(),
      this.fetchLoyaltyStats(),
      this.fetchTicketStats(),
    ]);

    const stats: DashboardStats = {
      // Users
      totalUsers: userStats.total || 0,
      activeUsers: userStats.active || 0,
      newUsersToday: userStats.newToday || 0,
      newUsersThisWeek: userStats.newThisWeek || 0,
      newUsersThisMonth: userStats.newThisMonth || 0,

      // Drivers
      totalDrivers: driverStats.total || 0,
      onlineDrivers: driverStats.online || 0,
      pendingDriverApprovals: driverStats.pending || 0,
      verifiedDrivers: driverStats.verified || 0,

      // Rides
      totalRides: rideStats.total || 0,
      activeRides: rideStats.active || 0,
      completedRidesToday: rideStats.completedToday || 0,
      cancelledRidesToday: rideStats.cancelledToday || 0,

      // Revenue
      totalRevenue: paymentStats.totalRevenue || 0,
      revenueToday: paymentStats.revenueToday || 0,
      revenueThisWeek: paymentStats.revenueThisWeek || 0,
      revenueThisMonth: paymentStats.revenueThisMonth || 0,

      // Other
      averageRating: rideStats.averageRating || 0,
      openTickets: ticketStats.open || 0,
      totalSubscriptions: subscriptionStats.total || 0,
      activeSubscriptions: subscriptionStats.active || 0,
      totalLoyaltyPoints: loyaltyStats.totalPoints || 0,

      lastUpdated: new Date(),
    };

    // Cache the stats
    await this.redis.setex(cacheKey, STATS_CACHE_TTL, JSON.stringify(stats));

    logger.info('Dashboard stats aggregated', { totalUsers: stats.totalUsers, totalRides: stats.totalRides });

    return stats;
  }

  /**
   * Get period-based statistics for charts and reports
   */
  async getPeriodStats(
    startDate: Date,
    endDate: Date,
    granularity: 'day' | 'week' | 'month' = 'day'
  ): Promise<PeriodStats[]> {
    const cacheKey = `admin:period:${startDate.toISOString()}:${endDate.toISOString()}:${granularity}`;

    // Check cache
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    // Fetch aggregated data from analytics service
    try {
      const response = await clients.analytics.get('/api/v1/admin/period-stats', {
        params: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          granularity,
        },
      });

      if (response.data?.data) {
        await this.redis.setex(cacheKey, PERIOD_STATS_CACHE_TTL, JSON.stringify(response.data.data));
        return response.data.data;
      }
    } catch (error) {
      logger.warn('Analytics service unavailable, falling back to aggregation');
    }

    // Fallback: Aggregate from individual services
    const stats = await this.aggregatePeriodStats(startDate, endDate, granularity);

    // Cache the results
    await this.redis.setex(cacheKey, PERIOD_STATS_CACHE_TTL, JSON.stringify(stats));

    return stats;
  }

  /**
   * Get real-time metrics for live dashboard
   */
  async getRealTimeMetrics(): Promise<{
    activeRides: number;
    onlineDrivers: number;
    waitingRiders: number;
    averageWaitTime: number;
    ridesInLastHour: number;
    revenueInLastHour: number;
  }> {
    const cacheKey = 'admin:realtime:metrics';

    // Short cache TTL for real-time data
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const [rideMetrics, driverMetrics] = await Promise.all([
      this.fetchRealTimeRideMetrics(),
      this.fetchRealTimeDriverMetrics(),
    ]);

    const metrics = {
      activeRides: rideMetrics.active || 0,
      onlineDrivers: driverMetrics.online || 0,
      waitingRiders: rideMetrics.waiting || 0,
      averageWaitTime: rideMetrics.avgWaitTime || 0,
      ridesInLastHour: rideMetrics.lastHour || 0,
      revenueInLastHour: rideMetrics.revenueLastHour || 0,
    };

    // Cache for 30 seconds
    await this.redis.setex(cacheKey, 30, JSON.stringify(metrics));

    return metrics;
  }

  /**
   * Get service health status
   */
  async getServiceHealth(): Promise<ServiceStats[]> {
    const services = Object.entries(clients);
    const healthChecks = await Promise.all(
      services.map(async ([name, client]) => {
        const startTime = Date.now();
        try {
          await client.get('/health', { timeout: 3000 });
          return {
            service: name,
            status: 'healthy' as const,
            responseTime: Date.now() - startTime,
            lastCheck: new Date(),
          };
        } catch (error: any) {
          const responseTime = Date.now() - startTime;
          return {
            service: name,
            status: responseTime > 2000 ? 'degraded' as const : 'down' as const,
            responseTime,
            lastCheck: new Date(),
          };
        }
      })
    );

    return healthChecks;
  }

  /**
   * Get revenue breakdown by category
   */
  async getRevenueBreakdown(startDate: Date, endDate: Date): Promise<{
    rideFares: number;
    subscriptions: number;
    commissions: number;
    cancellationFees: number;
    tips: number;
    other: number;
  }> {
    try {
      const response = await clients.payment.get('/api/v1/admin/revenue-breakdown', {
        params: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
      });

      return response.data?.data || {
        rideFares: 0,
        subscriptions: 0,
        commissions: 0,
        cancellationFees: 0,
        tips: 0,
        other: 0,
      };
    } catch {
      return {
        rideFares: 0,
        subscriptions: 0,
        commissions: 0,
        cancellationFees: 0,
        tips: 0,
        other: 0,
      };
    }
  }

  /**
   * Get geographic distribution stats
   */
  async getGeographicStats(): Promise<{
    topCities: Array<{ city: string; rides: number; revenue: number }>;
    topPickupLocations: Array<{ location: string; count: number }>;
    topDropoffLocations: Array<{ location: string; count: number }>;
  }> {
    try {
      const response = await clients.analytics.get('/api/v1/admin/geographic-stats');
      return response.data?.data || {
        topCities: [],
        topPickupLocations: [],
        topDropoffLocations: [],
      };
    } catch {
      return {
        topCities: [],
        topPickupLocations: [],
        topDropoffLocations: [],
      };
    }
  }

  // ===========================================
  // PRIVATE METHODS - Service Fetchers
  // ===========================================

  private async fetchUserStats(): Promise<Record<string, number>> {
    try {
      const response = await clients.user.get('/api/v1/admin/stats');
      return response.data?.data || {};
    } catch (error) {
      logger.warn('Failed to fetch user stats', { error });
      return {};
    }
  }

  private async fetchDriverStats(): Promise<Record<string, number>> {
    try {
      const response = await clients.driver.get('/api/v1/admin/stats');
      return response.data?.data || {};
    } catch (error) {
      logger.warn('Failed to fetch driver stats', { error });
      return {};
    }
  }

  private async fetchRideStats(): Promise<Record<string, number>> {
    try {
      const response = await clients.ride.get('/api/v1/admin/stats');
      return response.data?.data || {};
    } catch (error) {
      logger.warn('Failed to fetch ride stats', { error });
      return {};
    }
  }

  private async fetchPaymentStats(): Promise<Record<string, number>> {
    try {
      const response = await clients.payment.get('/api/v1/admin/stats');
      return response.data?.data || {};
    } catch (error) {
      logger.warn('Failed to fetch payment stats', { error });
      return {};
    }
  }

  private async fetchSubscriptionStats(): Promise<Record<string, number>> {
    try {
      const response = await clients.subscription.get('/api/v1/admin/stats');
      return response.data?.data || {};
    } catch (error) {
      logger.warn('Failed to fetch subscription stats', { error });
      return {};
    }
  }

  private async fetchLoyaltyStats(): Promise<Record<string, number>> {
    try {
      const response = await clients.loyalty.get('/api/v1/admin/stats');
      return response.data?.data || {};
    } catch (error) {
      logger.warn('Failed to fetch loyalty stats', { error });
      return {};
    }
  }

  private async fetchTicketStats(): Promise<Record<string, number>> {
    try {
      const response = await clients.notification.get('/api/v1/admin/ticket-stats');
      return response.data?.data || {};
    } catch (error) {
      logger.warn('Failed to fetch ticket stats', { error });
      return {};
    }
  }

  private async fetchRealTimeRideMetrics(): Promise<Record<string, number>> {
    try {
      const response = await clients.ride.get('/api/v1/admin/realtime');
      return response.data?.data || {};
    } catch {
      return {};
    }
  }

  private async fetchRealTimeDriverMetrics(): Promise<Record<string, number>> {
    try {
      const response = await clients.driver.get('/api/v1/admin/realtime');
      return response.data?.data || {};
    } catch {
      return {};
    }
  }

  /**
   * Aggregate period stats by fetching from services
   */
  private async aggregatePeriodStats(
    startDate: Date,
    endDate: Date,
    granularity: 'day' | 'week' | 'month'
  ): Promise<PeriodStats[]> {
    const stats: PeriodStats[] = [];
    const currentDate = new Date(startDate);

    while (currentDate <= endDate) {
      const periodEnd = this.getNextPeriod(currentDate, granularity);
      const periodKey = this.formatPeriod(currentDate, granularity);

      // Fetch stats for this period from each service
      const [rideData, paymentData, userData, driverData] = await Promise.all([
        this.fetchRideStatsForPeriod(currentDate, periodEnd),
        this.fetchPaymentStatsForPeriod(currentDate, periodEnd),
        this.fetchUserStatsForPeriod(currentDate, periodEnd),
        this.fetchDriverStatsForPeriod(currentDate, periodEnd),
      ]);

      stats.push({
        period: periodKey,
        rides: rideData.total || 0,
        completedRides: rideData.completed || 0,
        cancelledRides: rideData.cancelled || 0,
        revenue: paymentData.revenue || 0,
        newUsers: userData.newUsers || 0,
        newDrivers: driverData.newDrivers || 0,
        averageRideDistance: rideData.avgDistance || 0,
        averageRideDuration: rideData.avgDuration || 0,
        averageRating: rideData.avgRating || 0,
      });

      // Move to next period
      currentDate.setTime(periodEnd.getTime());
    }

    return stats;
  }

  private getNextPeriod(date: Date, granularity: 'day' | 'week' | 'month'): Date {
    const next = new Date(date);
    switch (granularity) {
      case 'day':
        next.setDate(next.getDate() + 1);
        break;
      case 'week':
        next.setDate(next.getDate() + 7);
        break;
      case 'month':
        next.setMonth(next.getMonth() + 1);
        break;
    }
    return next;
  }

  private formatPeriod(date: Date, granularity: 'day' | 'week' | 'month'): string {
    switch (granularity) {
      case 'day':
        return date.toISOString().split('T')[0];
      case 'week':
        return `${date.getFullYear()}-W${this.getWeekNumber(date)}`;
      case 'month':
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    }
  }

  private getWeekNumber(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  }

  private async fetchRideStatsForPeriod(start: Date, end: Date): Promise<Record<string, number>> {
    try {
      const response = await clients.ride.get('/api/v1/admin/stats/period', {
        params: { startDate: start.toISOString(), endDate: end.toISOString() },
      });
      return response.data?.data || {};
    } catch {
      return {};
    }
  }

  private async fetchPaymentStatsForPeriod(start: Date, end: Date): Promise<Record<string, number>> {
    try {
      const response = await clients.payment.get('/api/v1/admin/stats/period', {
        params: { startDate: start.toISOString(), endDate: end.toISOString() },
      });
      return response.data?.data || {};
    } catch {
      return {};
    }
  }

  private async fetchUserStatsForPeriod(start: Date, end: Date): Promise<Record<string, number>> {
    try {
      const response = await clients.user.get('/api/v1/admin/stats/period', {
        params: { startDate: start.toISOString(), endDate: end.toISOString() },
      });
      return response.data?.data || {};
    } catch {
      return {};
    }
  }

  private async fetchDriverStatsForPeriod(start: Date, end: Date): Promise<Record<string, number>> {
    try {
      const response = await clients.driver.get('/api/v1/admin/stats/period', {
        params: { startDate: start.toISOString(), endDate: end.toISOString() },
      });
      return response.data?.data || {};
    } catch {
      return {};
    }
  }

  /**
   * Clear all statistics cache
   */
  async clearCache(): Promise<void> {
    const keys = await this.redis.keys('admin:*');
    if (keys.length > 0) {
      await this.redis.del(...keys);
    }
    logger.info('Statistics cache cleared');
  }
}

export const statisticsService = new StatisticsService();
export default statisticsService;
