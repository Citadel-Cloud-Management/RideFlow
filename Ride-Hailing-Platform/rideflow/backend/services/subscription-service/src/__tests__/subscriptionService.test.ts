import { describe, it, expect, vi, beforeEach } from 'vitest';
import { subscriptionStore, usageStore } from '../database/redis';
import { stripeService } from '../services/stripeService';
import { SubscriptionStatus, BillingInterval, PlanChangeType } from '../types/index';

describe('SubscriptionService', () => {
  let SubscriptionService: typeof import('../services/subscriptionService').SubscriptionService;
  let subscriptionService: InstanceType<typeof SubscriptionService>;

  const mockSubscription = {
    id: 'sub-123',
    userId: 'user-456',
    userType: 'rider',
    plan: 'rider_pass',
    status: SubscriptionStatus.ACTIVE,
    billingInterval: BillingInterval.MONTHLY,
    stripeCustomerId: 'cus_test123',
    stripeSubscriptionId: 'sub_stripe123',
    stripePriceId: 'price_test123',
    currentPeriodStart: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000), // 15 days ago
    currentPeriodEnd: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000), // 15 days from now
    cancelAtPeriodEnd: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const module = await import('../services/subscriptionService');
    SubscriptionService = module.SubscriptionService;
    subscriptionService = new SubscriptionService();
  });

  describe('createSubscription', () => {
    it('should create a new subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (subscriptionStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      const result = await subscriptionService.createSubscription({
        userId: 'user-456',
        userType: 'rider',
        plan: 'rider_pass',
        billingInterval: BillingInterval.MONTHLY,
        paymentMethodId: 'pm_test123',
      });

      expect(result.subscription).toHaveProperty('id');
      expect(result.subscription.userId).toBe('user-456');
      expect(result.subscription.plan).toBe('rider_pass');
      expect(result.subscription.status).toBe(SubscriptionStatus.ACTIVE);
      expect(subscriptionStore.save).toHaveBeenCalled();
      expect(stripeService.createSubscription).toHaveBeenCalled();
    });

    it('should throw error if user already has active subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);

      await expect(
        subscriptionService.createSubscription({
          userId: 'user-456',
          userType: 'rider',
          plan: 'rider_pass',
          billingInterval: BillingInterval.MONTHLY,
          paymentMethodId: 'pm_test123',
        })
      ).rejects.toThrow('User already has an active subscription');
    });

    it('should throw error for invalid plan', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(
        subscriptionService.createSubscription({
          userId: 'user-456',
          userType: 'rider',
          plan: 'invalid_plan',
          billingInterval: BillingInterval.MONTHLY,
          paymentMethodId: 'pm_test123',
        })
      ).rejects.toThrow('Invalid plan');
    });
  });

  describe('getSubscription', () => {
    it('should return user subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);

      const result = await subscriptionService.getSubscription('user-456');

      expect(result).toEqual(mockSubscription);
      expect(subscriptionStore.getByUserId).toHaveBeenCalledWith('user-456');
    });

    it('should return null for user without subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await subscriptionService.getSubscription('user-789');

      expect(result).toBeNull();
    });
  });

  describe('cancelSubscription', () => {
    it('should cancel subscription at period end', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);
      (subscriptionStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      const result = await subscriptionService.cancelSubscription('user-456', false, 'Too expensive');

      expect(result.cancelAtPeriodEnd).toBe(true);
      expect(result.cancelledAt).toBeDefined();
      expect(stripeService.cancelSubscription).toHaveBeenCalledWith(
        'sub_stripe123',
        false
      );
    });

    it('should cancel subscription immediately', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);
      (subscriptionStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      const result = await subscriptionService.cancelSubscription('user-456', true);

      expect(result.status).toBe(SubscriptionStatus.CANCELLED);
      expect(stripeService.cancelSubscription).toHaveBeenCalledWith(
        'sub_stripe123',
        true
      );
    });

    it('should throw error if no subscription found', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(
        subscriptionService.cancelSubscription('user-789')
      ).rejects.toThrow('No active subscription found');
    });
  });

  describe('resumeSubscription', () => {
    it('should resume cancelled subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...mockSubscription,
        cancelAtPeriodEnd: true,
        cancelledAt: new Date(),
      });
      (subscriptionStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      const result = await subscriptionService.resumeSubscription('user-456');

      expect(result.cancelAtPeriodEnd).toBe(false);
      expect(result.cancelledAt).toBeUndefined();
      expect(stripeService.resumeSubscription).toHaveBeenCalled();
    });

    it('should throw error if subscription not scheduled for cancellation', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);

      await expect(
        subscriptionService.resumeSubscription('user-456')
      ).rejects.toThrow('Subscription is not scheduled for cancellation');
    });
  });

  describe('applyBenefits', () => {
    it('should apply surge cap benefit', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);

      const result = await subscriptionService.applyBenefits({
        userId: 'user-456',
        rideId: 'ride-123',
        baseFare: 2000,
        surgeMultiplier: 2.0, // 2x surge
        distanceMiles: 3,
      });

      expect(result.surgeCapped).toBe(true);
      expect(result.appliedSurge).toBe(1.5); // Rider Pass caps at 1.5x
      expect(result.originalSurge).toBe(2.0);
      expect(result.discountedFare).toBeLessThan(result.originalFare);
      expect(result.benefitsApplied).toContain('Surge capped at 1.5x');
    });

    it('should apply percentage discount', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);

      const result = await subscriptionService.applyBenefits({
        userId: 'user-456',
        rideId: 'ride-123',
        baseFare: 2000,
        surgeMultiplier: 1.0, // No surge
        distanceMiles: 3,
      });

      expect(result.discountPercentage).toBe(5); // Rider Pass 5% discount
      expect(result.discountAmount).toBeGreaterThan(0);
      expect(result.benefitsApplied).toContain('5% discount');
    });

    it('should return original fare when no subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await subscriptionService.applyBenefits({
        userId: 'user-789',
        rideId: 'ride-123',
        baseFare: 2000,
        surgeMultiplier: 1.5,
        distanceMiles: 3,
      });

      expect(result.discountedFare).toBe(result.originalFare);
      expect(result.discountAmount).toBe(0);
      expect(result.surgeCapped).toBe(false);
      expect(result.benefitsApplied).toHaveLength(0);
    });

    it('should return original fare for inactive subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...mockSubscription,
        status: SubscriptionStatus.CANCELLED,
      });

      const result = await subscriptionService.applyBenefits({
        userId: 'user-456',
        rideId: 'ride-123',
        baseFare: 2000,
        surgeMultiplier: 1.5,
        distanceMiles: 3,
      });

      expect(result.discountedFare).toBe(result.originalFare);
      expect(result.benefitsApplied).toHaveLength(0);
    });

    it('should track usage when benefits are applied', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);

      await subscriptionService.applyBenefits({
        userId: 'user-456',
        rideId: 'ride-123',
        baseFare: 2000,
        surgeMultiplier: 2.0,
        distanceMiles: 3,
      });

      expect(usageStore.incrementRides).toHaveBeenCalledWith('sub-123');
      expect(usageStore.addSavings).toHaveBeenCalled();
    });
  });

  describe('hasPriorityMatching', () => {
    it('should return true for plan with priority matching', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...mockSubscription,
        plan: 'rider_plus',
      });

      const result = await subscriptionService.hasPriorityMatching('user-456');

      expect(result).toBe(true);
    });

    it('should return false for plan without priority matching', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);

      const result = await subscriptionService.hasPriorityMatching('user-456');

      expect(result).toBe(false);
    });

    it('should return false for user without subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await subscriptionService.hasPriorityMatching('user-789');

      expect(result).toBe(false);
    });
  });

  describe('hasFreeCancellation', () => {
    it('should return true for plan with free cancellation', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);

      const result = await subscriptionService.hasFreeCancellation('user-456');

      expect(result).toBe(true);
    });

    it('should return false for user without subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await subscriptionService.hasFreeCancellation('user-789');

      expect(result).toBe(false);
    });
  });

  describe('getUsageStats', () => {
    it('should return usage statistics', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);
      (usageStore.getOrCreate as ReturnType<typeof vi.fn>).mockResolvedValue({
        ridesWithBenefit: 10,
        discountSavings: 500,
        surgeSavings: 300,
        unlimitedRidesUsed: 0,
      });

      const result = await subscriptionService.getUsageStats('user-456');

      expect(result).toHaveProperty('ridesWithBenefit', 10);
      expect(result).toHaveProperty('discountSavings', 500);
      expect(result).toHaveProperty('surgeSavings', 300);
    });

    it('should return null for user without subscription', async () => {
      (subscriptionStore.getByUserId as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await subscriptionService.getUsageStats('user-789');

      expect(result).toBeNull();
    });
  });

  describe('getAvailablePlans', () => {
    it('should return plans for rider user type', () => {
      const result = subscriptionService.getAvailablePlans('rider');

      expect(result).toBeInstanceOf(Array);
      expect(result.length).toBeGreaterThan(0);
      expect(result.every((plan: any) => plan.userType === 'rider')).toBe(true);
    });

    it('should return plans for driver user type', () => {
      const result = subscriptionService.getAvailablePlans('driver');

      expect(result).toBeInstanceOf(Array);
      expect(result.every((plan: any) => plan.userType === 'driver')).toBe(true);
    });
  });

  describe('handleStripeEvent', () => {
    it('should handle subscription updated event', async () => {
      (subscriptionStore.getByStripeSubscriptionId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);
      (subscriptionStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      await subscriptionService.handleStripeEvent({
        type: 'customer.subscription.updated',
        data: {
          object: {
            id: 'sub_stripe123',
            status: 'active',
            current_period_start: Math.floor(Date.now() / 1000),
            current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
            cancel_at_period_end: false,
          },
        },
      });

      expect(subscriptionStore.save).toHaveBeenCalled();
    });

    it('should handle subscription deleted event', async () => {
      (subscriptionStore.getByStripeSubscriptionId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);
      (subscriptionStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      await subscriptionService.handleStripeEvent({
        type: 'customer.subscription.deleted',
        data: {
          object: {
            id: 'sub_stripe123',
          },
        },
      });

      expect(subscriptionStore.save).toHaveBeenCalled();
    });

    it('should handle invoice paid event', async () => {
      (subscriptionStore.getByStripeSubscriptionId as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...mockSubscription,
        status: SubscriptionStatus.PAST_DUE,
      });
      (subscriptionStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      await subscriptionService.handleStripeEvent({
        type: 'invoice.paid',
        data: {
          object: {
            subscription: 'sub_stripe123',
            period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
            amount_paid: 2999,
          },
        },
      });

      expect(subscriptionStore.save).toHaveBeenCalled();
    });

    it('should handle payment failed event', async () => {
      (subscriptionStore.getByStripeSubscriptionId as ReturnType<typeof vi.fn>).mockResolvedValue(mockSubscription);
      (subscriptionStore.save as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);

      await subscriptionService.handleStripeEvent({
        type: 'invoice.payment_failed',
        data: {
          object: {
            subscription: 'sub_stripe123',
            amount_due: 2999,
            next_payment_attempt: Math.floor(Date.now() / 1000) + 3 * 24 * 60 * 60,
          },
        },
      });

      expect(subscriptionStore.save).toHaveBeenCalled();
    });
  });
});
