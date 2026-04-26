import { v4 as uuidv4 } from 'uuid';
import { logger } from '../config/logger';
import { config } from '../config/index';
import { PLANS, getPlanById } from '../config/plans';
import {
  Subscription,
  SubscriptionStatus,
  SubscriptionPlan,
  BillingInterval,
  UserType,
  CreateSubscriptionRequest,
  CreateSubscriptionResponse,
  ApplyBenefitsRequest,
  ApplyBenefitsResponse,
  SubscriptionUsage,
  PlanChangeType,
  PlanChangePreview,
  ProrationDetails,
  BenefitsComparison,
  UpgradeDowngradeRequest,
  UpgradeDowngradeResponse,
  PlanBenefits,
} from '../types/index';
import {
  subscriptionStore,
  usageStore,
  stripeCustomerStore,
} from '../database/redis';
import { stripeService } from './stripeService';
import { userClient } from './clients/userClient';
import { notificationClient } from './clients/notificationClient';
import { eventPublisher } from '../events/publisher';

// ===========================================
// SUBSCRIPTION SERVICE
// ===========================================

export class SubscriptionService {
  /**
   * Create a new subscription
   */
  async createSubscription(request: CreateSubscriptionRequest): Promise<CreateSubscriptionResponse> {
    const { userId, userType, plan, billingInterval, paymentMethodId } = request;

    logger.info({ userId, plan, billingInterval }, 'Creating subscription');

    // Validate plan matches user type
    const planDef = getPlanById(plan);
    if (!planDef) {
      throw new Error(`Invalid plan: ${plan}`);
    }

    if (planDef.userType !== userType) {
      throw new Error(`Plan ${plan} is not available for ${userType}s`);
    }

    // Check for existing subscription
    const existing = await subscriptionStore.getByUserId(userId);
    if (existing && existing.status === SubscriptionStatus.ACTIVE) {
      throw new Error('User already has an active subscription');
    }

    // Get user info
    const userInfo = await userClient.getUserInfo(userId);
    if (!userInfo) {
      throw new Error('User not found');
    }

    // Create or get Stripe customer
    const customer = await stripeService.getOrCreateCustomer({
      userId,
      email: userInfo.email,
      name: userInfo.name,
      phone: userInfo.phone,
    });

    // Create Stripe subscription
    const stripeSubscription = await stripeService.createSubscription({
      customerId: customer.id,
      plan,
      billingInterval,
      paymentMethodId,
      trialDays: config.subscription.trialDays,
    });

    // Determine initial status
    let status: SubscriptionStatus;
    if (stripeSubscription.trial_end) {
      status = SubscriptionStatus.TRIALING;
    } else if (stripeSubscription.status === 'active') {
      status = SubscriptionStatus.ACTIVE;
    } else {
      status = SubscriptionStatus.UNPAID;
    }

    // Create subscription record
    const subscription: Subscription = {
      id: uuidv4(),
      userId,
      userType,
      plan,
      status,
      billingInterval,
      stripeCustomerId: customer.id,
      stripeSubscriptionId: stripeSubscription.id,
      stripePriceId: stripeSubscription.items.data[0].price.id,
      currentPeriodStart: new Date(stripeSubscription.current_period_start * 1000),
      currentPeriodEnd: new Date(stripeSubscription.current_period_end * 1000),
      cancelAtPeriodEnd: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      trialStart: stripeSubscription.trial_start
        ? new Date(stripeSubscription.trial_start * 1000)
        : undefined,
      trialEnd: stripeSubscription.trial_end
        ? new Date(stripeSubscription.trial_end * 1000)
        : undefined,
    };

    await subscriptionStore.save(subscription);

    // Publish event
    await eventPublisher.publishSubscriptionCreated({
      subscriptionId: subscription.id,
      userId,
      userType,
      plan,
      status,
      currentPeriodEnd: subscription.currentPeriodEnd,
    });

    // Send welcome notification
    await notificationClient.notifySubscriptionCreated({
      userId,
      planName: planDef.name,
      trialDays: config.subscription.trialDays,
    });

    logger.info({ subscriptionId: subscription.id, userId }, 'Subscription created');

    // Get client secret if payment is needed
    let clientSecret: string | undefined;
    const invoice = stripeSubscription.latest_invoice as any;
    if (invoice?.payment_intent?.client_secret) {
      clientSecret = invoice.payment_intent.client_secret;
    }

    return {
      subscription,
      clientSecret,
    };
  }

  /**
   * Get user's subscription
   */
  async getSubscription(userId: string): Promise<Subscription | null> {
    return subscriptionStore.getByUserId(userId);
  }

  /**
   * Get subscription by ID
   */
  async getSubscriptionById(subscriptionId: string): Promise<Subscription | null> {
    return subscriptionStore.getById(subscriptionId);
  }

  /**
   * Update subscription plan
   */
  async updatePlan(
    userId: string,
    newPlan: SubscriptionPlan,
    newBillingInterval?: BillingInterval
  ): Promise<Subscription> {
    const subscription = await subscriptionStore.getByUserId(userId);
    if (!subscription) {
      throw new Error('No active subscription found');
    }

    const planDef = getPlanById(newPlan);
    if (!planDef) {
      throw new Error(`Invalid plan: ${newPlan}`);
    }

    if (planDef.userType !== subscription.userType) {
      throw new Error(`Plan ${newPlan} is not available for ${subscription.userType}s`);
    }

    const billingInterval = newBillingInterval || subscription.billingInterval;

    // Update in Stripe
    const updated = await stripeService.updateSubscription({
      subscriptionId: subscription.stripeSubscriptionId,
      plan: newPlan,
      billingInterval,
    });

    // Update local record
    subscription.plan = newPlan;
    subscription.billingInterval = billingInterval;
    subscription.stripePriceId = updated.items.data[0].price.id;
    subscription.currentPeriodEnd = new Date(updated.current_period_end * 1000);
    subscription.updatedAt = new Date();

    await subscriptionStore.save(subscription);

    // Notify user
    await notificationClient.notifyPlanChanged({
      userId,
      oldPlan: subscription.plan,
      newPlan: planDef.name,
    });

    logger.info({ userId, newPlan }, 'Subscription plan updated');

    return subscription;
  }

  /**
   * Get plan tier for comparison (higher tier = better plan)
   */
  private getPlanTier(plan: SubscriptionPlan): number {
    const tierMap: Record<SubscriptionPlan, number> = {
      [SubscriptionPlan.RIDER_PASS]: 1,
      [SubscriptionPlan.RIDER_PLUS]: 2,
      [SubscriptionPlan.RIDER_UNLIMITED]: 3,
      [SubscriptionPlan.DRIVER_PRO]: 1,
    };
    return tierMap[plan] || 0;
  }

  /**
   * Determine the type of plan change
   */
  private determinePlanChangeType(
    currentPlan: SubscriptionPlan,
    newPlan: SubscriptionPlan,
    currentInterval: BillingInterval,
    newInterval: BillingInterval
  ): PlanChangeType {
    if (currentPlan === newPlan) {
      return currentInterval !== newInterval
        ? PlanChangeType.INTERVAL_CHANGE
        : PlanChangeType.SAME_TIER;
    }

    const currentTier = this.getPlanTier(currentPlan);
    const newTier = this.getPlanTier(newPlan);

    if (newTier > currentTier) {
      return PlanChangeType.UPGRADE;
    } else if (newTier < currentTier) {
      return PlanChangeType.DOWNGRADE;
    }

    return PlanChangeType.SAME_TIER;
  }

  /**
   * Calculate proration for plan change
   */
  private calculateProration(
    subscription: Subscription,
    currentPlan: SubscriptionPlan,
    newPlan: SubscriptionPlan,
    currentInterval: BillingInterval,
    newInterval: BillingInterval
  ): ProrationDetails {
    const currentPlanDef = PLANS[currentPlan];
    const newPlanDef = PLANS[newPlan];

    const now = new Date();
    const periodStart = subscription.currentPeriodStart;
    const periodEnd = subscription.currentPeriodEnd;

    // Calculate days in period and days remaining
    const totalDaysInPeriod = Math.ceil(
      (periodEnd.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24)
    );
    const daysUsed = Math.ceil(
      (now.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24)
    );
    const daysRemaining = Math.max(0, totalDaysInPeriod - daysUsed);

    // Get prices based on interval
    const currentPrice =
      currentInterval === BillingInterval.YEARLY
        ? currentPlanDef.yearlyPrice
        : currentPlanDef.monthlyPrice;

    const newPrice =
      newInterval === BillingInterval.YEARLY
        ? newPlanDef.yearlyPrice
        : newPlanDef.monthlyPrice;

    // Calculate daily rates
    const currentDailyRate = currentPrice / totalDaysInPeriod;
    const newDailyRate = newPrice / totalDaysInPeriod;

    // Credit for unused time on current plan
    const currentPlanCredit = currentDailyRate * daysRemaining;

    // Charge for remaining time on new plan
    const newPlanCharge = newDailyRate * daysRemaining;

    // Net amount (positive = user pays, negative = credit)
    const netAmount = newPlanCharge - currentPlanCredit;

    return {
      currentPlanDaysRemaining: daysRemaining,
      currentPlanDailyRate: Math.round(currentDailyRate * 100) / 100,
      currentPlanCredit: Math.round(currentPlanCredit * 100) / 100,
      newPlanDailyRate: Math.round(newDailyRate * 100) / 100,
      newPlanCharge: Math.round(newPlanCharge * 100) / 100,
      netAmount: Math.round(netAmount * 100) / 100,
      effectiveDate: now,
    };
  }

  /**
   * Compare benefits between two plans
   */
  private compareBenefits(
    currentBenefits: PlanBenefits,
    newBenefits: PlanBenefits
  ): BenefitsComparison[] {
    const comparisons: BenefitsComparison[] = [];
    const benefitKeys = Object.keys(currentBenefits) as (keyof PlanBenefits)[];

    for (const key of benefitKeys) {
      const currentValue = currentBenefits[key];
      const newValue = newBenefits[key];

      let improved = false;

      if (typeof currentValue === 'number' && typeof newValue === 'number') {
        improved = newValue > currentValue;
      } else if (typeof currentValue === 'boolean' && typeof newValue === 'boolean') {
        improved = newValue && !currentValue;
      } else if (currentValue === null && newValue !== null) {
        improved = true;
      }

      if (currentValue !== newValue) {
        comparisons.push({
          benefit: key,
          currentValue,
          newValue,
          improved,
        });
      }
    }

    return comparisons;
  }

  /**
   * Preview a plan change before executing
   */
  async previewPlanChange(
    userId: string,
    newPlan: SubscriptionPlan,
    newBillingInterval?: BillingInterval
  ): Promise<PlanChangePreview> {
    const subscription = await subscriptionStore.getByUserId(userId);
    if (!subscription) {
      throw new Error('No active subscription found');
    }

    if (subscription.status !== SubscriptionStatus.ACTIVE &&
        subscription.status !== SubscriptionStatus.TRIALING) {
      throw new Error('Cannot change plan on inactive subscription');
    }

    const newPlanDef = getPlanById(newPlan);
    if (!newPlanDef) {
      throw new Error(`Invalid plan: ${newPlan}`);
    }

    if (newPlanDef.userType !== subscription.userType) {
      throw new Error(`Plan ${newPlan} is not available for ${subscription.userType}s`);
    }

    const currentPlanDef = PLANS[subscription.plan];
    const currentInterval = subscription.billingInterval;
    const targetInterval = newBillingInterval || currentInterval;

    const changeType = this.determinePlanChangeType(
      subscription.plan,
      newPlan,
      currentInterval,
      targetInterval
    );

    const proration = this.calculateProration(
      subscription,
      subscription.plan,
      newPlan,
      currentInterval,
      targetInterval
    );

    const benefitsChanges = this.compareBenefits(
      currentPlanDef.benefits,
      newPlanDef.benefits
    );

    // Generate warnings
    const warnings: string[] = [];

    if (changeType === PlanChangeType.DOWNGRADE) {
      const lostBenefits = benefitsChanges.filter((b) => !b.improved);
      if (lostBenefits.length > 0) {
        warnings.push(
          `You will lose the following benefits: ${lostBenefits.map((b) => b.benefit).join(', ')}`
        );
      }
    }

    if (subscription.cancelAtPeriodEnd) {
      warnings.push('Your scheduled cancellation will be removed if you change plans');
    }

    if (proration.netAmount < 0) {
      warnings.push(
        `You will receive a credit of ₦${Math.abs(proration.netAmount).toFixed(2)}`
      );
    }

    // Determine effective date based on change type
    let effectiveDate = new Date();
    let nextBillingDate = subscription.currentPeriodEnd;

    if (changeType === PlanChangeType.DOWNGRADE) {
      // Downgrades typically take effect at period end
      effectiveDate = subscription.currentPeriodEnd;
      warnings.push(
        `Downgrade will take effect on ${effectiveDate.toLocaleDateString()}`
      );
    }

    const currentPrice =
      currentInterval === BillingInterval.YEARLY
        ? currentPlanDef.yearlyPrice
        : currentPlanDef.monthlyPrice;

    const newPrice =
      targetInterval === BillingInterval.YEARLY
        ? newPlanDef.yearlyPrice
        : newPlanDef.monthlyPrice;

    return {
      currentPlan: subscription.plan,
      newPlan,
      changeType,
      currentBillingInterval: currentInterval,
      newBillingInterval: targetInterval,
      currentPrice,
      newPrice,
      proration,
      benefitsChanges,
      newBenefits: newPlanDef.benefits,
      effectiveDate,
      nextBillingDate,
      warnings,
    };
  }

  /**
   * Execute a plan upgrade or downgrade
   */
  async upgradeDowngrade(request: UpgradeDowngradeRequest): Promise<UpgradeDowngradeResponse> {
    const { subscriptionId, newPlan, newBillingInterval, prorationBehavior, effectiveDate } = request;

    const subscription = await subscriptionStore.getById(subscriptionId);
    if (!subscription) {
      throw new Error('Subscription not found');
    }

    if (subscription.status !== SubscriptionStatus.ACTIVE &&
        subscription.status !== SubscriptionStatus.TRIALING) {
      throw new Error('Cannot change plan on inactive subscription');
    }

    const newPlanDef = getPlanById(newPlan);
    if (!newPlanDef) {
      throw new Error(`Invalid plan: ${newPlan}`);
    }

    if (newPlanDef.userType !== subscription.userType) {
      throw new Error(`Plan ${newPlan} is not available for ${subscription.userType}s`);
    }

    const targetInterval = newBillingInterval || subscription.billingInterval;
    const changeType = this.determinePlanChangeType(
      subscription.plan,
      newPlan,
      subscription.billingInterval,
      targetInterval
    );

    logger.info(
      {
        subscriptionId,
        userId: subscription.userId,
        currentPlan: subscription.plan,
        newPlan,
        changeType,
      },
      'Processing plan change'
    );

    // Calculate proration before change
    const proration = this.calculateProration(
      subscription,
      subscription.plan,
      newPlan,
      subscription.billingInterval,
      targetInterval
    );

    // Map proration behavior to Stripe
    const stripeProrationBehavior =
      prorationBehavior === 'none'
        ? 'none'
        : prorationBehavior === 'always_invoice'
        ? 'always_invoice'
        : 'create_prorations';

    // Determine if immediate or at period end
    const applyImmediately = effectiveDate !== 'next_billing_cycle';

    // For downgrades, we typically apply at period end
    const shouldApplyAtPeriodEnd =
      changeType === PlanChangeType.DOWNGRADE && effectiveDate !== 'now';

    // Update in Stripe
    const updatedStripeSubscription = await stripeService.updateSubscription({
      subscriptionId: subscription.stripeSubscriptionId,
      plan: newPlan,
      billingInterval: targetInterval,
      prorationBehavior: stripeProrationBehavior,
      billingCycleAnchor: shouldApplyAtPeriodEnd ? 'unchanged' : undefined,
    });

    // Store the old plan for notification
    const oldPlan = subscription.plan;

    // Update local subscription record
    subscription.plan = newPlan;
    subscription.billingInterval = targetInterval;
    subscription.stripePriceId = updatedStripeSubscription.items.data[0].price.id;
    subscription.currentPeriodEnd = new Date(
      updatedStripeSubscription.current_period_end * 1000
    );

    // Remove cancellation if set
    if (subscription.cancelAtPeriodEnd) {
      subscription.cancelAtPeriodEnd = false;
      subscription.cancelledAt = undefined;
    }

    subscription.updatedAt = new Date();
    await subscriptionStore.save(subscription);

    // Determine amounts charged/credited
    let amountCharged: number | undefined;
    let amountCredited: number | undefined;
    let invoiceId: string | undefined;

    if (proration.netAmount > 0) {
      amountCharged = proration.netAmount;
    } else if (proration.netAmount < 0) {
      amountCredited = Math.abs(proration.netAmount);
    }

    // Get invoice if generated
    const latestInvoice = updatedStripeSubscription.latest_invoice as any;
    if (latestInvoice?.id) {
      invoiceId = latestInvoice.id;
    }

    // Send notification
    await notificationClient.notifyPlanChanged({
      userId: subscription.userId,
      oldPlan: PLANS[oldPlan].name,
      newPlan: newPlanDef.name,
      changeType,
      effectiveDate: shouldApplyAtPeriodEnd
        ? subscription.currentPeriodEnd
        : new Date(),
    });

    // Publish event
    await eventPublisher.publishPlanChanged({
      subscriptionId: subscription.id,
      userId: subscription.userId,
      oldPlan,
      newPlan,
      changeType,
      proration,
    });

    const resultEffectiveDate = shouldApplyAtPeriodEnd
      ? subscription.currentPeriodEnd
      : new Date();

    const message =
      changeType === PlanChangeType.UPGRADE
        ? `Successfully upgraded to ${newPlanDef.name}`
        : changeType === PlanChangeType.DOWNGRADE
        ? `Your plan will be changed to ${newPlanDef.name} on ${resultEffectiveDate.toLocaleDateString()}`
        : changeType === PlanChangeType.INTERVAL_CHANGE
        ? `Successfully changed billing interval to ${targetInterval}ly`
        : `Plan updated to ${newPlanDef.name}`;

    logger.info(
      {
        subscriptionId,
        userId: subscription.userId,
        changeType,
        amountCharged,
        amountCredited,
      },
      'Plan change completed'
    );

    return {
      success: true,
      subscription,
      changeType,
      proration,
      invoiceId,
      amountCharged,
      amountCredited,
      effectiveDate: resultEffectiveDate,
      message,
    };
  }

  /**
   * Cancel subscription
   */
  async cancelSubscription(userId: string, immediately = false, reason?: string): Promise<Subscription> {
    const subscription = await subscriptionStore.getByUserId(userId);
    if (!subscription) {
      throw new Error('No active subscription found');
    }

    // Cancel in Stripe
    await stripeService.cancelSubscription(subscription.stripeSubscriptionId, immediately);

    // Update local record
    if (immediately) {
      subscription.status = SubscriptionStatus.CANCELLED;
    } else {
      subscription.cancelAtPeriodEnd = true;
    }
    subscription.cancelledAt = new Date();
    subscription.updatedAt = new Date();

    await subscriptionStore.save(subscription);

    // Publish event
    await eventPublisher.publishSubscriptionCancelled({
      subscriptionId: subscription.id,
      userId,
      plan: subscription.plan,
      cancelledAt: subscription.cancelledAt,
      reason,
    });

    // Notify user
    await notificationClient.notifySubscriptionCancelled({
      userId,
      planName: PLANS[subscription.plan].name,
      endDate: subscription.currentPeriodEnd,
      immediately,
    });

    logger.info({ userId, immediately }, 'Subscription cancelled');

    return subscription;
  }

  /**
   * Resume a cancelled subscription
   */
  async resumeSubscription(userId: string): Promise<Subscription> {
    const subscription = await subscriptionStore.getByUserId(userId);
    if (!subscription) {
      throw new Error('No subscription found');
    }

    if (!subscription.cancelAtPeriodEnd) {
      throw new Error('Subscription is not scheduled for cancellation');
    }

    // Resume in Stripe
    await stripeService.resumeSubscription(subscription.stripeSubscriptionId);

    // Update local record
    subscription.cancelAtPeriodEnd = false;
    subscription.cancelledAt = undefined;
    subscription.updatedAt = new Date();

    await subscriptionStore.save(subscription);

    logger.info({ userId }, 'Subscription resumed');

    return subscription;
  }

  /**
   * Check if subscription is in a valid state to receive benefits
   * SECURITY: This is the critical entitlement enforcement check
   */
  private isSubscriptionValidForBenefits(subscription: Subscription | null): subscription is Subscription {
    if (!subscription) {
      return false;
    }

    // SECURITY: Check subscription status
    const validStatuses = [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING];
    if (!validStatuses.includes(subscription.status)) {
      logger.info({
        userId: subscription.userId,
        status: subscription.status,
      }, 'Benefits denied: Invalid subscription status');
      return false;
    }

    // SECURITY: Check for trial expiration
    if (subscription.status === SubscriptionStatus.TRIALING && subscription.trialEnd) {
      const now = new Date();
      if (now > subscription.trialEnd) {
        logger.warn({
          userId: subscription.userId,
          trialEnd: subscription.trialEnd,
        }, 'Benefits denied: Trial has expired');
        return false;
      }
    }

    // SECURITY: Deny benefits if past due (payment failed)
    if (subscription.status === SubscriptionStatus.PAST_DUE) {
      logger.warn({
        userId: subscription.userId,
      }, 'Benefits denied: Subscription is past due');
      return false;
    }

    // SECURITY: Check if subscription period has ended
    if (subscription.currentPeriodEnd) {
      const now = new Date();
      if (now > subscription.currentPeriodEnd && !subscription.cancelAtPeriodEnd) {
        logger.warn({
          userId: subscription.userId,
          periodEnd: subscription.currentPeriodEnd,
        }, 'Benefits denied: Subscription period has ended');
        return false;
      }
    }

    return true;
  }

  /**
   * Apply subscription benefits to a ride
   */
  async applyBenefits(request: ApplyBenefitsRequest): Promise<ApplyBenefitsResponse> {
    const { userId, rideId, baseFare, surgeMultiplier, distanceMiles } = request;

    const subscription = await subscriptionStore.getByUserId(userId);

    // SECURITY: Validate subscription is in good standing before applying benefits
    if (!this.isSubscriptionValidForBenefits(subscription)) {
      return {
        originalFare: baseFare * surgeMultiplier,
        discountedFare: baseFare * surgeMultiplier,
        discountAmount: 0,
        discountPercentage: 0,
        surgeCapped: false,
        originalSurge: surgeMultiplier,
        appliedSurge: surgeMultiplier,
        isFreeRide: false,
        benefitsApplied: [],
      };
    }

    const plan = PLANS[subscription.plan];
    const benefits = plan.benefits;
    const benefitsApplied: string[] = [];

    // Check for unlimited rides
    let isFreeRide = false;
    if (benefits.unlimitedRidesUnderMiles && distanceMiles <= benefits.unlimitedRidesUnderMiles) {
      isFreeRide = true;
      benefitsApplied.push(`Free ride (under ${benefits.unlimitedRidesUnderMiles} miles)`);
    }

    // Apply surge cap
    let appliedSurge = surgeMultiplier;
    let surgeCapped = false;
    if (benefits.surgeCap !== null && surgeMultiplier > benefits.surgeCap) {
      appliedSurge = benefits.surgeCap;
      surgeCapped = true;
      benefitsApplied.push(`Surge capped at ${benefits.surgeCap}x`);
    } else if (benefits.surgeCap === null && surgeMultiplier > 1) {
      // No surge pricing benefit
      appliedSurge = 1;
      surgeCapped = true;
      benefitsApplied.push('No surge pricing');
    }

    // Calculate fares
    const originalFare = baseFare * surgeMultiplier;
    let discountedFare = baseFare * appliedSurge;

    // Apply discount percentage
    let discountAmount = 0;
    if (benefits.discountPercentage > 0 && !isFreeRide) {
      discountAmount = discountedFare * (benefits.discountPercentage / 100);
      discountedFare -= discountAmount;
      benefitsApplied.push(`${benefits.discountPercentage}% discount`);
    }

    // Free ride = $0
    if (isFreeRide) {
      discountAmount = originalFare;
      discountedFare = 0;
    }

    // Calculate surge savings
    const surgeSavings = (surgeMultiplier - appliedSurge) * baseFare;

    // Track usage
    await usageStore.incrementRides(subscription.id);
    if (discountAmount > 0 || surgeSavings > 0) {
      await usageStore.addSavings(subscription.id, discountAmount, surgeSavings);
    }
    if (isFreeRide) {
      await usageStore.incrementUnlimitedRides(subscription.id);
    }

    logger.debug(
      {
        userId,
        rideId,
        originalFare,
        discountedFare,
        benefitsApplied,
      },
      'Applied subscription benefits'
    );

    return {
      originalFare,
      discountedFare,
      discountAmount,
      discountPercentage: benefits.discountPercentage,
      surgeCapped,
      originalSurge: surgeMultiplier,
      appliedSurge,
      isFreeRide,
      benefitsApplied,
    };
  }

  /**
   * Check if user has priority matching benefit
   * SECURITY: Uses centralized validation to check trial expiration and payment status
   */
  async hasPriorityMatching(userId: string): Promise<boolean> {
    const subscription = await subscriptionStore.getByUserId(userId);
    if (!this.isSubscriptionValidForBenefits(subscription)) {
      return false;
    }

    return PLANS[subscription!.plan].benefits.priorityMatching;
  }

  /**
   * Check if user has free cancellation benefit
   * SECURITY: Uses centralized validation to check trial expiration and payment status
   */
  async hasFreeCancellation(userId: string): Promise<boolean> {
    const subscription = await subscriptionStore.getByUserId(userId);
    if (!this.isSubscriptionValidForBenefits(subscription)) {
      return false;
    }

    return PLANS[subscription!.plan].benefits.freeCancellations;
  }

  /**
   * Check if driver has priority visibility benefit
   * SECURITY: Uses centralized validation to check trial expiration and payment status
   */
  async hasPriorityVisibility(driverId: string): Promise<boolean> {
    const subscription = await subscriptionStore.getByUserId(driverId);
    if (!this.isSubscriptionValidForBenefits(subscription)) {
      return false;
    }

    return PLANS[subscription!.plan].benefits.priorityVisibility;
  }

  /**
   * Get subscription usage stats
   */
  async getUsageStats(userId: string): Promise<SubscriptionUsage | null> {
    const subscription = await subscriptionStore.getByUserId(userId);
    if (!subscription) {
      return null;
    }

    const period = getCurrentPeriod();
    return usageStore.getOrCreate(subscription.id, period);
  }

  /**
   * Get available plans for user type
   */
  getAvailablePlans(userType: UserType) {
    return Object.values(PLANS).filter((plan) => plan.userType === userType);
  }

  /**
   * Handle Stripe webhook events
   */
  async handleStripeEvent(event: any): Promise<void> {
    const { type, data } = event;

    switch (type) {
      case 'customer.subscription.updated':
        await this.handleSubscriptionUpdated(data.object);
        break;

      case 'customer.subscription.deleted':
        await this.handleSubscriptionDeleted(data.object);
        break;

      case 'invoice.paid':
        await this.handleInvoicePaid(data.object);
        break;

      case 'invoice.payment_failed':
        await this.handlePaymentFailed(data.object);
        break;

      default:
        logger.debug({ type }, 'Unhandled Stripe event');
    }
  }

  private async handleSubscriptionUpdated(stripeSubscription: any): Promise<void> {
    const subscription = await subscriptionStore.getByStripeSubscriptionId(stripeSubscription.id);
    if (!subscription) {
      logger.warn({ stripeSubscriptionId: stripeSubscription.id }, 'Subscription not found for update');
      return;
    }

    // Map Stripe status to our status
    const statusMap: Record<string, SubscriptionStatus> = {
      active: SubscriptionStatus.ACTIVE,
      past_due: SubscriptionStatus.PAST_DUE,
      unpaid: SubscriptionStatus.UNPAID,
      canceled: SubscriptionStatus.CANCELLED,
      trialing: SubscriptionStatus.TRIALING,
      paused: SubscriptionStatus.PAUSED,
    };

    subscription.status = statusMap[stripeSubscription.status] || subscription.status;
    subscription.currentPeriodStart = new Date(stripeSubscription.current_period_start * 1000);
    subscription.currentPeriodEnd = new Date(stripeSubscription.current_period_end * 1000);
    subscription.cancelAtPeriodEnd = stripeSubscription.cancel_at_period_end;
    subscription.updatedAt = new Date();

    await subscriptionStore.save(subscription);

    logger.info({ subscriptionId: subscription.id, status: subscription.status }, 'Subscription updated from webhook');
  }

  private async handleSubscriptionDeleted(stripeSubscription: any): Promise<void> {
    const subscription = await subscriptionStore.getByStripeSubscriptionId(stripeSubscription.id);
    if (!subscription) return;

    subscription.status = SubscriptionStatus.CANCELLED;
    subscription.cancelledAt = new Date();
    subscription.updatedAt = new Date();

    await subscriptionStore.save(subscription);

    logger.info({ subscriptionId: subscription.id }, 'Subscription deleted from webhook');
  }

  private async handleInvoicePaid(invoice: any): Promise<void> {
    const subscription = await subscriptionStore.getByStripeSubscriptionId(invoice.subscription);
    if (!subscription) return;

    // Update status to active if was past_due
    if (subscription.status === SubscriptionStatus.PAST_DUE) {
      subscription.status = SubscriptionStatus.ACTIVE;
      subscription.updatedAt = new Date();
      await subscriptionStore.save(subscription);
    }

    // Publish renewal event
    await eventPublisher.publishSubscriptionRenewed({
      subscriptionId: subscription.id,
      userId: subscription.userId,
      plan: subscription.plan,
      newPeriodEnd: new Date(invoice.period_end * 1000),
      amountPaid: invoice.amount_paid / 100,
    });

    logger.info({ subscriptionId: subscription.id }, 'Invoice paid');
  }

  private async handlePaymentFailed(invoice: any): Promise<void> {
    const subscription = await subscriptionStore.getByStripeSubscriptionId(invoice.subscription);
    if (!subscription) return;

    subscription.status = SubscriptionStatus.PAST_DUE;
    subscription.updatedAt = new Date();
    await subscriptionStore.save(subscription);

    // Notify user
    await notificationClient.notifyPaymentFailed({
      userId: subscription.userId,
      amount: invoice.amount_due / 100,
      retryDate: invoice.next_payment_attempt
        ? new Date(invoice.next_payment_attempt * 1000)
        : undefined,
    });

    // Publish event
    await eventPublisher.publishPaymentFailed({
      subscriptionId: subscription.id,
      userId: subscription.userId,
      amount: invoice.amount_due / 100,
      failureReason: invoice.last_payment_error?.message || 'Payment failed',
    });

    logger.warn({ subscriptionId: subscription.id }, 'Payment failed');
  }
}

function getCurrentPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export const subscriptionService = new SubscriptionService();
