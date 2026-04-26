/**
 * Subscription Service Client
 * Fetches subscription benefits for riders from the subscription-service
 */

import { logger } from '../config/logger';

const SUBSCRIPTION_SERVICE_URL = process.env.SUBSCRIPTION_SERVICE_URL || 'http://subscription-service:3010';
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || '';

export interface SubscriptionBenefits {
  hasSubscription: boolean;
  planId?: string;
  planName?: string;
  discountPercentage: number;
  noSurgePricing: boolean;
  priorityMatching: boolean;
  freeRidesRemaining: number;
  monthlyDiscountedRides: number;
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
        discountPercentage?: number;
        noSurgePricing?: boolean;
        priorityMatching?: boolean;
        freeRidesRemaining?: number;
        monthlyDiscountedRides?: number;
      };

      return {
        hasSubscription: true,
        planId: data.planId,
        planName: data.planName,
        discountPercentage: data.discountPercentage || 0,
        noSurgePricing: data.noSurgePricing || false,
        priorityMatching: data.priorityMatching || false,
        freeRidesRemaining: data.freeRidesRemaining || 0,
        monthlyDiscountedRides: data.monthlyDiscountedRides || 0,
      };
    } catch (error) {
      logger.error({ error, riderId }, 'Failed to fetch subscription benefits');
      return this.getDefaultBenefits();
    }
  }

  /**
   * Apply subscription benefits to fare estimates
   */
  applyBenefitsToFare(
    baseFare: number,
    surgeMultiplier: number,
    benefits: SubscriptionBenefits
  ): { adjustedFare: number; adjustedSurge: number; savingsAmount: number } {
    let adjustedFare = baseFare;
    let adjustedSurge = surgeMultiplier;
    let savingsAmount = 0;

    // If subscriber has no-surge benefit, remove surge
    if (benefits.noSurgePricing && surgeMultiplier > 1) {
      // Calculate surge portion of fare and remove it
      const surgePortion = baseFare - (baseFare / surgeMultiplier);
      savingsAmount += surgePortion;
      adjustedFare = baseFare / surgeMultiplier;
      adjustedSurge = 1.0;
    }

    // Apply discount percentage
    if (benefits.discountPercentage > 0) {
      const discount = adjustedFare * (benefits.discountPercentage / 100);
      savingsAmount += discount;
      adjustedFare = adjustedFare - discount;
    }

    // Round to whole numbers
    adjustedFare = Math.round(adjustedFare);
    savingsAmount = Math.round(savingsAmount);

    return { adjustedFare, adjustedSurge, savingsAmount };
  }

  private getDefaultBenefits(): SubscriptionBenefits {
    return {
      hasSubscription: false,
      discountPercentage: 0,
      noSurgePricing: false,
      priorityMatching: false,
      freeRidesRemaining: 0,
      monthlyDiscountedRides: 0,
    };
  }
}

export const subscriptionClient = new SubscriptionClient();
