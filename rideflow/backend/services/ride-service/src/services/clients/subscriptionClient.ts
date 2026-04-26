import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';

const client = axios.create({
  baseURL: config.services.subscription,
  timeout: 10000,
});

// ===========================================
// SUBSCRIPTION SERVICE CLIENT
// ===========================================
export const subscriptionClient = {
  /**
   * Check if user has free cancellation benefit
   */
  async hasFreeCancellationBenefit(userId: string): Promise<boolean> {
    try {
      const response = await client.get(`/api/v1/benefits/free-cancellation/${userId}`);
      return response.data.hasFreeCancellation === true;
    } catch (error: any) {
      logger.error({ error, userId }, 'Failed to check free cancellation benefit');
      // Default to false if we can't verify the benefit
      if (error.response?.status === 404) {
        return false;
      }
      // For other errors, log but don't block cancellation
      return false;
    }
  },

  /**
   * Get user's active subscription details
   */
  async getActiveSubscription(userId: string): Promise<{
    hasSubscription: boolean;
    plan?: string;
    benefits?: string[];
  }> {
    try {
      const response = await client.get(`/api/v1/subscriptions/users/${userId}/active`);
      return {
        hasSubscription: true,
        plan: response.data.plan,
        benefits: response.data.benefits,
      };
    } catch (error: any) {
      logger.error({ error, userId }, 'Failed to get active subscription');
      if (error.response?.status === 404) {
        return { hasSubscription: false };
      }
      return { hasSubscription: false };
    }
  },
};
