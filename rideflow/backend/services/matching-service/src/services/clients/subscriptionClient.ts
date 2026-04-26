/**
 * Subscription Service Client
 * Fetches subscription benefits for riders from the subscription-service
 */

import { logger } from '../../config/logger';

const SUBSCRIPTION_SERVICE_URL = process.env.SUBSCRIPTION_SERVICE_URL || 'http://subscription-service:3010';
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || '';

export interface SubscriptionBenefits {
  hasSubscription: boolean;
  planId?: string;
  planName?: string;
  priorityMatching: boolean;
  expandedSearchRadius: boolean;
  preferredDrivers: boolean;
}

class SubscriptionClient {
  /**
   * Get subscription benefits for a rider
   */
  async getBenefits(riderId: string): Promise<SubscriptionBenefits> {
    try {
      const response = await fetch(
        `${SUBSCRIPTION_SERVICE_URL}/api/v1/subscriptions/benefits/${riderId}`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-api-key': INTERNAL_API_KEY,
          },
        }
      );

      if (!response.ok) {
        // No subscription or error - return default (no benefits)
        return this.getDefaultBenefits();
      }

      const data = await response.json() as {
        planId?: string;
        planName?: string;
        priorityMatching?: boolean;
        expandedSearchRadius?: boolean;
        preferredDrivers?: boolean;
      };

      return {
        hasSubscription: true,
        planId: data.planId,
        planName: data.planName,
        priorityMatching: data.priorityMatching || false,
        expandedSearchRadius: data.expandedSearchRadius || false,
        preferredDrivers: data.preferredDrivers || false,
      };
    } catch (error) {
      logger.error({ error, riderId }, 'Failed to fetch subscription benefits');
      return this.getDefaultBenefits();
    }
  }

  /**
   * Apply subscription benefits to matching parameters
   */
  applyBenefitsToMatching(
    baseMaxDistance: number,
    baseMaxDrivers: number,
    benefits: SubscriptionBenefits
  ): { maxDistance: number; maxDrivers: number; priorityBoost: number } {
    let maxDistance = baseMaxDistance;
    let maxDrivers = baseMaxDrivers;
    let priorityBoost = 0;

    if (benefits.priorityMatching) {
      // Subscribers get priority boost in matching score
      priorityBoost = 0.15; // 15% boost to their position in queue
    }

    if (benefits.expandedSearchRadius) {
      // Expand search radius by 50% for subscribers
      maxDistance = Math.min(maxDistance * 1.5, 20); // Cap at 20km
    }

    // Subscribers can see more driver options
    if (benefits.hasSubscription) {
      maxDrivers = Math.min(maxDrivers + 3, 10);
    }

    return { maxDistance, maxDrivers, priorityBoost };
  }

  private getDefaultBenefits(): SubscriptionBenefits {
    return {
      hasSubscription: false,
      priorityMatching: false,
      expandedSearchRadius: false,
      preferredDrivers: false,
    };
  }
}

export const subscriptionClient = new SubscriptionClient();
