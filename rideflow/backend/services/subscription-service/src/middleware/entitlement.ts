import { Request, Response, NextFunction } from 'express';
import { subscriptionStore } from '../database/redis';
import { logger } from '../config/logger';
import { config } from '../config/index';
import { SubscriptionStatus, Subscription, SubscriptionPlan, PlanBenefits } from '../types/index';
import { PLANS } from '../config/plans';

// ===========================================
// ENTITLEMENT TYPES
// ===========================================

export interface EntitlementCheckResult {
  hasAccess: boolean;
  subscription: Subscription | null;
  plan: typeof PLANS[SubscriptionPlan] | null;
  benefits: PlanBenefits | null;
  reason?: string;
  isGracePeriod: boolean;
  gracePeriodEndsAt?: Date;
}

export interface FeatureAccess {
  feature: string;
  hasAccess: boolean;
  reason?: string;
}

// ===========================================
// ENTITLEMENT SERVICE
// ===========================================

export class EntitlementService {
  /**
   * SECURITY: Central entitlement check that validates subscription status
   * This is the single source of truth for determining if a user has access
   */
  async checkEntitlement(userId: string): Promise<EntitlementCheckResult> {
    const subscription = await subscriptionStore.getByUserId(userId);

    if (!subscription) {
      return {
        hasAccess: false,
        subscription: null,
        plan: null,
        benefits: null,
        reason: 'No subscription found',
        isGracePeriod: false,
      };
    }

    const plan = PLANS[subscription.plan];
    const now = new Date();

    // SECURITY: Check subscription status
    switch (subscription.status) {
      case SubscriptionStatus.ACTIVE:
        // Check if subscription period has ended
        if (now > subscription.currentPeriodEnd) {
          logger.warn({
            userId,
            subscriptionId: subscription.id,
            periodEnd: subscription.currentPeriodEnd,
          }, 'Subscription period ended but status still active');

          return {
            hasAccess: false,
            subscription,
            plan,
            benefits: null,
            reason: 'Subscription period has ended',
            isGracePeriod: false,
          };
        }

        return {
          hasAccess: true,
          subscription,
          plan,
          benefits: plan.benefits,
          isGracePeriod: false,
        };

      case SubscriptionStatus.TRIALING:
        // SECURITY: Check trial expiration
        if (subscription.trialEnd && now > subscription.trialEnd) {
          logger.warn({
            userId,
            subscriptionId: subscription.id,
            trialEnd: subscription.trialEnd,
          }, 'Trial has expired');

          return {
            hasAccess: false,
            subscription,
            plan,
            benefits: null,
            reason: 'Trial period has expired',
            isGracePeriod: false,
          };
        }

        return {
          hasAccess: true,
          subscription,
          plan,
          benefits: plan.benefits,
          isGracePeriod: false,
        };

      case SubscriptionStatus.PAST_DUE:
        // SECURITY: Implement grace period for failed payments
        const gracePeriodDays = config.subscription.gracePeriodDays;
        const paymentFailedAt = subscription.updatedAt;
        const gracePeriodEndsAt = new Date(paymentFailedAt);
        gracePeriodEndsAt.setDate(gracePeriodEndsAt.getDate() + gracePeriodDays);

        if (now <= gracePeriodEndsAt) {
          logger.info({
            userId,
            subscriptionId: subscription.id,
            gracePeriodEndsAt,
          }, 'User in grace period - allowing limited access');

          return {
            hasAccess: true,
            subscription,
            plan,
            benefits: plan.benefits,
            isGracePeriod: true,
            gracePeriodEndsAt,
            reason: `Payment failed - grace period ends ${gracePeriodEndsAt.toISOString()}`,
          };
        }

        logger.warn({
          userId,
          subscriptionId: subscription.id,
        }, 'Grace period expired - revoking access');

        return {
          hasAccess: false,
          subscription,
          plan,
          benefits: null,
          reason: 'Payment failed and grace period has expired',
          isGracePeriod: false,
        };

      case SubscriptionStatus.UNPAID:
      case SubscriptionStatus.CANCELLED:
      case SubscriptionStatus.PAUSED:
        return {
          hasAccess: false,
          subscription,
          plan,
          benefits: null,
          reason: `Subscription is ${subscription.status}`,
          isGracePeriod: false,
        };

      default:
        logger.error({
          userId,
          status: subscription.status,
        }, 'Unknown subscription status');

        return {
          hasAccess: false,
          subscription,
          plan,
          benefits: null,
          reason: 'Unknown subscription status',
          isGracePeriod: false,
        };
    }
  }

  /**
   * SECURITY: Check if user has access to a specific feature
   * Feature gates based on subscription tier
   */
  async checkFeatureAccess(userId: string, feature: keyof PlanBenefits): Promise<FeatureAccess> {
    const entitlement = await this.checkEntitlement(userId);

    if (!entitlement.hasAccess || !entitlement.benefits) {
      return {
        feature,
        hasAccess: false,
        reason: entitlement.reason || 'No active subscription',
      };
    }

    const benefitValue = entitlement.benefits[feature];

    // Handle boolean features
    if (typeof benefitValue === 'boolean') {
      return {
        feature,
        hasAccess: benefitValue,
        reason: benefitValue ? undefined : `Feature ${feature} not included in your plan`,
      };
    }

    // Handle numeric features (non-null means has access)
    if (typeof benefitValue === 'number' || benefitValue !== null) {
      return {
        feature,
        hasAccess: true,
      };
    }

    return {
      feature,
      hasAccess: false,
      reason: `Feature ${feature} not included in your plan`,
    };
  }

  /**
   * Check multiple features at once
   */
  async checkMultipleFeatures(
    userId: string,
    features: (keyof PlanBenefits)[]
  ): Promise<Record<string, FeatureAccess>> {
    const entitlement = await this.checkEntitlement(userId);
    const results: Record<string, FeatureAccess> = {};

    for (const feature of features) {
      if (!entitlement.hasAccess || !entitlement.benefits) {
        results[feature] = {
          feature,
          hasAccess: false,
          reason: entitlement.reason || 'No active subscription',
        };
        continue;
      }

      const benefitValue = entitlement.benefits[feature];

      if (typeof benefitValue === 'boolean') {
        results[feature] = {
          feature,
          hasAccess: benefitValue,
          reason: benefitValue ? undefined : `Feature ${feature} not included in your plan`,
        };
      } else if (typeof benefitValue === 'number' || benefitValue !== null) {
        results[feature] = {
          feature,
          hasAccess: true,
        };
      } else {
        results[feature] = {
          feature,
          hasAccess: false,
          reason: `Feature ${feature} not included in your plan`,
        };
      }
    }

    return results;
  }

  /**
   * Get all benefits for a user (cached check)
   */
  async getUserBenefits(userId: string): Promise<{
    hasSubscription: boolean;
    planId?: string;
    planName?: string;
    benefits?: PlanBenefits;
    status?: SubscriptionStatus;
    isGracePeriod: boolean;
    gracePeriodEndsAt?: Date;
    currentPeriodEnd?: Date;
  }> {
    const entitlement = await this.checkEntitlement(userId);

    if (!entitlement.hasAccess) {
      return {
        hasSubscription: false,
        isGracePeriod: false,
      };
    }

    return {
      hasSubscription: true,
      planId: entitlement.subscription!.plan,
      planName: entitlement.plan!.name,
      benefits: entitlement.benefits!,
      status: entitlement.subscription!.status,
      isGracePeriod: entitlement.isGracePeriod,
      gracePeriodEndsAt: entitlement.gracePeriodEndsAt,
      currentPeriodEnd: entitlement.subscription!.currentPeriodEnd,
    };
  }
}

export const entitlementService = new EntitlementService();

// ===========================================
// MIDDLEWARE
// ===========================================

/**
 * SECURITY: Middleware to require an active subscription
 * Use this to protect premium endpoints
 */
export const requireActiveSubscription = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const userId = req.user?.id;

  if (!userId) {
    res.status(401).json({
      success: false,
      error: 'Authentication required',
    });
    return;
  }

  const entitlement = await entitlementService.checkEntitlement(userId);

  if (!entitlement.hasAccess) {
    logger.warn({
      userId,
      reason: entitlement.reason,
    }, 'Access denied - no active subscription');

    res.status(403).json({
      success: false,
      error: 'Active subscription required',
      code: 'SUBSCRIPTION_REQUIRED',
      reason: entitlement.reason,
    });
    return;
  }

  // Attach entitlement info to request for downstream use
  (req as any).entitlement = entitlement;

  // Warn if in grace period
  if (entitlement.isGracePeriod) {
    res.setHeader('X-Grace-Period', 'true');
    res.setHeader('X-Grace-Period-Ends', entitlement.gracePeriodEndsAt!.toISOString());
  }

  next();
};

/**
 * SECURITY: Middleware to require a specific feature
 * Use this to protect feature-specific endpoints
 */
export const requireFeature = (feature: keyof PlanBenefits) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
      return;
    }

    const featureAccess = await entitlementService.checkFeatureAccess(userId, feature);

    if (!featureAccess.hasAccess) {
      logger.warn({
        userId,
        feature,
        reason: featureAccess.reason,
      }, 'Feature access denied');

      res.status(403).json({
        success: false,
        error: `Feature '${feature}' is not available in your subscription plan`,
        code: 'FEATURE_NOT_AVAILABLE',
        reason: featureAccess.reason,
        feature,
      });
      return;
    }

    next();
  };
};

/**
 * SECURITY: Middleware to require a specific subscription tier or higher
 */
export const requirePlanTier = (minimumPlan: SubscriptionPlan) => {
  const tierMap: Record<SubscriptionPlan, number> = {
    [SubscriptionPlan.RIDER_PASS]: 1,
    [SubscriptionPlan.RIDER_PLUS]: 2,
    [SubscriptionPlan.RIDER_UNLIMITED]: 3,
    [SubscriptionPlan.DRIVER_PRO]: 1,
  };

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
      return;
    }

    const entitlement = await entitlementService.checkEntitlement(userId);

    if (!entitlement.hasAccess || !entitlement.subscription) {
      res.status(403).json({
        success: false,
        error: 'Active subscription required',
        code: 'SUBSCRIPTION_REQUIRED',
      });
      return;
    }

    const userTier = tierMap[entitlement.subscription.plan] || 0;
    const requiredTier = tierMap[minimumPlan] || 0;

    if (userTier < requiredTier) {
      logger.warn({
        userId,
        currentPlan: entitlement.subscription.plan,
        requiredPlan: minimumPlan,
      }, 'Plan tier too low');

      res.status(403).json({
        success: false,
        error: `This feature requires ${PLANS[minimumPlan].name} or higher`,
        code: 'PLAN_UPGRADE_REQUIRED',
        currentPlan: entitlement.subscription.plan,
        requiredPlan: minimumPlan,
      });
      return;
    }

    (req as any).entitlement = entitlement;
    next();
  };
};

/**
 * Optional subscription check - attaches entitlement info but doesn't block
 * Useful for endpoints that have different behavior for subscribers
 */
export const attachSubscriptionInfo = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const userId = req.user?.id;

  if (userId) {
    const entitlement = await entitlementService.checkEntitlement(userId);
    (req as any).entitlement = entitlement;
  }

  next();
};
