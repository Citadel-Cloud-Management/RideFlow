import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';

const client = axios.create({
  baseURL: config.services.user,
  timeout: 5000,
});

export interface UserInfo {
  id: string;
  email: string;
  name?: string;
  phone?: string;
  role: 'rider' | 'driver';
}

export const userClient = {
  /**
   * Get user information
   */
  async getUserInfo(userId: string): Promise<UserInfo | null> {
    try {
      const response = await client.get(`/api/v1/users/${userId}`);
      return response.data.data?.user || null;
    } catch (error: any) {
      if (error.response?.status === 404) {
        return null;
      }
      logger.error({ error, userId }, 'Failed to get user info');

      // Return mock data for development
      if (config.server.env === 'development') {
        return {
          id: userId,
          email: `user_${userId}@example.com`,
          name: 'Test User',
          phone: '+1234567890',
          role: 'rider',
        };
      }

      throw error;
    }
  },

  /**
   * Update user's subscription status
   */
  async updateUserSubscriptionStatus(
    userId: string,
    subscriptionId: string | null,
    planName: string | null
  ): Promise<void> {
    try {
      await client.patch(`/api/v1/users/${userId}/subscription`, {
        subscriptionId,
        planName,
        hasActiveSubscription: subscriptionId !== null,
      });
    } catch (error) {
      logger.error({ error, userId }, 'Failed to update user subscription status');
      // Non-critical, don't throw
    }
  },
};
