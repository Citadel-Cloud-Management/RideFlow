import axios, { AxiosInstance } from 'axios';
import { config } from '../config/index';
import { logger } from '../config/logger';
import { circuitBreakerRegistry } from '../utils/circuitBreaker';

// ===========================================
// SERVICE CLIENTS
// ===========================================

function createClient(baseURL: string, serviceName: string): AxiosInstance {
  const client = axios.create({
    baseURL,
    timeout: 10000,
  });

  // Initialize circuit breaker for this service
  const breaker = circuitBreakerRegistry.getOrCreate(serviceName, {
    failureThreshold: 5,
    resetTimeout: 30000,
    halfOpenMaxAttempts: 3,
    timeout: 10000
  });

  // Register event handlers
  breaker.on('open', (stats) => {
    logger.error({
      service: serviceName,
      state: 'OPEN',
      failures: stats.failures
    }, 'Circuit breaker OPEN for service');
  });
  client.interceptors.response.use(
    (response) => response,
    (error) => {
      logger.error({ error: error.message, url: error.config?.url }, 'Service request failed');
      return Promise.reject(error);
    }
  );

  return client;
}

// Helper function to wrap API calls with circuit breaker
async function withCircuitBreaker<T>(
  serviceName: string,
  operation: () => Promise<T>,
  fallback: T
): Promise<T> {
  const breaker = circuitBreakerRegistry.get(serviceName);
  if (!breaker) {
    try {
      return await operation();
    } catch {
      return fallback;
    }
  }

  try {
    return await breaker.execute(operation, async () => fallback);
  } catch {
    return fallback;
  }
}

const userClient = createClient(config.services.user, 'user-service');
const driverClient = createClient(config.services.driver, 'driver-service');
const rideClient = createClient(config.services.ride, 'ride-service');
const paymentClient = createClient(config.services.payment, 'payment-service');
const subscriptionClient = createClient(config.services.subscription, 'subscription-service');
const loyaltyClient = createClient(config.services.loyalty, 'loyalty-service');

// ===========================================
// SERVICE INTERFACES
// ===========================================

export const serviceClients = {
  user: {
    async getStats() {
      try {
        const response = await userClient.get('/api/v1/admin/stats');
        return response.data.data;
      } catch {
        return { total: 0 };
      }
    },

    async getUsers(params: { page: number; limit: number; search?: string; status?: string }) {
      try {
        const response = await userClient.get('/api/v1/admin/users', { params });
        return response.data.data;
      } catch {
        return { items: [], total: 0 };
      }
    },

    async getUserDetails(userId: string) {
      try {
        const response = await userClient.get(`/api/v1/admin/users/${userId}`);
        return response.data.data;
      } catch {
        return null;
      }
    },

    async updateStatus(userId: string, status: string, reason?: string) {
      const response = await userClient.patch(`/api/v1/admin/users/${userId}/status`, {
        status,
        reason,
      });
      return response.data;
    },
  },

  driver: {
    async getStats() {
      try {
        const response = await driverClient.get('/api/v1/admin/stats');
        return response.data.data;
      } catch {
        return { total: 0, online: 0, pending: 0 };
      }
    },

    async getDrivers(params: { page: number; limit: number; search?: string; status?: string }) {
      try {
        const response = await driverClient.get('/api/v1/admin/drivers', { params });
        return response.data.data;
      } catch {
        return { items: [], total: 0 };
      }
    },

    async getDriverDetails(driverId: string) {
      try {
        const response = await driverClient.get(`/api/v1/admin/drivers/${driverId}`);
        return response.data.data;
      } catch {
        return null;
      }
    },

    async updateStatus(driverId: string, status: string, reason?: string) {
      const response = await driverClient.patch(`/api/v1/admin/drivers/${driverId}/status`, {
        status,
        reason,
      });
      return response.data;
    },

    async getPendingApprovals() {
      try {
        const response = await driverClient.get('/api/v1/admin/drivers/pending');
        return response.data.data;
      } catch {
        return { items: [], total: 0 };
      }
    },
  },

  ride: {
    async getStats() {
      try {
        const response = await rideClient.get('/api/v1/admin/stats');
        return response.data.data;
      } catch {
        return { total: 0, active: 0 };
      }
    },

    async getRides(params: {
      page: number;
      limit: number;
      search?: string;
      status?: string;
      startDate?: string;
      endDate?: string;
    }) {
      try {
        const response = await rideClient.get('/api/v1/admin/rides', { params });
        return response.data.data;
      } catch {
        return { items: [], total: 0 };
      }
    },

    async getRideDetails(rideId: string) {
      try {
        const response = await rideClient.get(`/api/v1/admin/rides/${rideId}`);
        return response.data.data;
      } catch {
        return null;
      }
    },

    async cancelRide(rideId: string, reason: string) {
      const response = await rideClient.post(`/api/v1/admin/rides/${rideId}/cancel`, {
        reason,
      });
      return response.data;
    },

    async getActiveRides() {
      try {
        const response = await rideClient.get('/api/v1/admin/rides/active');
        return response.data.data;
      } catch {
        return { items: [], total: 0 };
      }
    },
  },

  payment: {
    async getStats() {
      try {
        const response = await paymentClient.get('/api/v1/admin/stats');
        return response.data.data;
      } catch {
        return { totalRevenue: 0 };
      }
    },

    async getPayments(params: {
      page: number;
      limit: number;
      type?: string;
      status?: string;
      startDate?: string;
      endDate?: string;
    }) {
      try {
        const response = await paymentClient.get('/api/v1/admin/payments', { params });
        return response.data.data;
      } catch {
        return { items: [], total: 0 };
      }
    },

    async processRefund(paymentId: string, amount: number, reason: string) {
      const response = await paymentClient.post(`/api/v1/admin/payments/${paymentId}/refund`, {
        amount,
        reason,
      });
      return response.data;
    },

    async getPayouts(params: { page: number; limit: number; status?: string }) {
      try {
        const response = await paymentClient.get('/api/v1/admin/payouts', { params });
        return response.data.data;
      } catch {
        return { items: [], total: 0 };
      }
    },

    async processPayouts(driverIds: string[]) {
      const response = await paymentClient.post('/api/v1/admin/payouts/process', {
        driverIds,
      });
      return response.data;
    },
  },

  subscription: {
    async getStats() {
      try {
        const response = await subscriptionClient.get('/api/v1/admin/stats');
        return response.data.data;
      } catch {
        return { totalSubscribers: 0, mrr: 0 };
      }
    },

    async getSubscriptions(params: { page: number; limit: number; plan?: string; status?: string }) {
      try {
        const response = await subscriptionClient.get('/api/v1/admin/subscriptions', { params });
        return response.data.data;
      } catch {
        return { items: [], total: 0 };
      }
    },
  },

  loyalty: {
    async getStats() {
      try {
        const response = await loyaltyClient.get('/api/v1/admin/stats');
        return response.data.data;
      } catch {
        return { totalMembers: 0, pointsIssued: 0 };
      }
    },

    async getLeaderboard(period?: string) {
      try {
        const response = await loyaltyClient.get('/api/v1/loyalty/leaderboard', {
          params: { period },
        });
        return response.data.data;
      } catch {
        return { leaderboard: [] };
      }
    },
  },
};
