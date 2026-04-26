import {
  PlanDefinition,
  SubscriptionPlan,
  UserType,
} from '../types/index';

// ===========================================
// SUBSCRIPTION PLAN DEFINITIONS
// ===========================================

export const PLANS: Record<SubscriptionPlan, PlanDefinition> = {
  // ===========================================
  // RIDER PLANS
  // ===========================================

  [SubscriptionPlan.RIDER_PASS]: {
    id: SubscriptionPlan.RIDER_PASS,
    name: 'Rider Pass',
    description: 'Save 10% on every ride with priority matching',
    userType: UserType.RIDER,
    monthlyPrice: 999, // $9.99 in cents
    yearlyPrice: 9990, // $99.90 (2 months free)
    currency: 'usd',
    benefits: {
      discountPercentage: 10,
      surgeCap: 1.3, // Surge capped at 1.3x
      priorityMatching: true,
      freeCancellations: false,
      premiumSupport: false,
      unlimitedRidesUnderMiles: null,
      priorityVisibility: false,
      analyticsAccess: false,
      earningsPredictions: false,
    },
  },

  [SubscriptionPlan.RIDER_PLUS]: {
    id: SubscriptionPlan.RIDER_PLUS,
    name: 'Rider Plus',
    description: 'Save 20% on every ride with no surge pricing',
    userType: UserType.RIDER,
    monthlyPrice: 1999, // $19.99
    yearlyPrice: 19990, // $199.90 (2 months free)
    currency: 'usd',
    benefits: {
      discountPercentage: 20,
      surgeCap: null, // No surge pricing
      priorityMatching: true,
      freeCancellations: true,
      premiumSupport: false,
      unlimitedRidesUnderMiles: null,
      priorityVisibility: false,
      analyticsAccess: false,
      earningsPredictions: false,
    },
  },

  [SubscriptionPlan.RIDER_UNLIMITED]: {
    id: SubscriptionPlan.RIDER_UNLIMITED,
    name: 'Rider Unlimited',
    description: 'Unlimited rides under 5 miles with premium support',
    userType: UserType.RIDER,
    monthlyPrice: 9900, // $99.00
    yearlyPrice: 99000, // $990.00 (2 months free)
    currency: 'usd',
    benefits: {
      discountPercentage: 25,
      surgeCap: null, // No surge pricing
      priorityMatching: true,
      freeCancellations: true,
      premiumSupport: true,
      unlimitedRidesUnderMiles: 5, // Unlimited rides under 5 miles
      priorityVisibility: false,
      analyticsAccess: false,
      earningsPredictions: false,
    },
  },

  // ===========================================
  // DRIVER PLANS
  // ===========================================

  [SubscriptionPlan.DRIVER_PRO]: {
    id: SubscriptionPlan.DRIVER_PRO,
    name: 'Driver Pro',
    description: 'Priority visibility, analytics dashboard & earnings predictions',
    userType: UserType.DRIVER,
    monthlyPrice: 1500, // $15.00
    yearlyPrice: 15000, // $150.00 (2 months free)
    currency: 'usd',
    benefits: {
      discountPercentage: 0,
      surgeCap: null,
      priorityMatching: false,
      freeCancellations: false,
      premiumSupport: true,
      unlimitedRidesUnderMiles: null,
      priorityVisibility: true, // Shown first in rider requests
      analyticsAccess: true, // Full analytics dashboard
      earningsPredictions: true, // AI-powered earnings predictions
    },
  },
};

// ===========================================
// HELPER FUNCTIONS
// ===========================================

export function getPlanById(planId: SubscriptionPlan): PlanDefinition | undefined {
  return PLANS[planId];
}

export function getPlansByUserType(userType: UserType): PlanDefinition[] {
  return Object.values(PLANS).filter((plan) => plan.userType === userType);
}

export function getRiderPlans(): PlanDefinition[] {
  return getPlansByUserType(UserType.RIDER);
}

export function getDriverPlans(): PlanDefinition[] {
  return getPlansByUserType(UserType.DRIVER);
}

export function calculateYearlySavings(plan: PlanDefinition): number {
  const monthlyTotal = plan.monthlyPrice * 12;
  return monthlyTotal - plan.yearlyPrice;
}
