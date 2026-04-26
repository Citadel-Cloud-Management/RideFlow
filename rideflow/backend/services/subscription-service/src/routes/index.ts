import { Router, Request, Response, NextFunction } from 'express';
import { subscriptionService } from '../services/subscriptionService';
import { stripeService } from '../services/stripeService';
import { logger } from '../config/logger';
import { config } from '../config/index';
import {
  SubscriptionPlan,
  BillingInterval,
  UserType,
} from '../types/index';
import { PLANS, getRiderPlans, getDriverPlans } from '../config/plans';

const router = Router();

// ===========================================
// PUBLIC ENDPOINTS
// ===========================================

/**
 * Get available plans
 * GET /api/v1/subscriptions/plans
 */
router.get('/plans', (req: Request, res: Response) => {
  const { userType } = req.query;

  let plans;
  if (userType === 'rider') {
    plans = getRiderPlans();
  } else if (userType === 'driver') {
    plans = getDriverPlans();
  } else {
    plans = Object.values(PLANS);
  }

  res.json({
    success: true,
    data: { plans },
  });
});

/**
 * Get plan details
 * GET /api/v1/subscriptions/plans/:planId
 */
router.get('/plans/:planId', (req: Request, res: Response) => {
  const { planId } = req.params;
  const plan = PLANS[planId as SubscriptionPlan];

  if (!plan) {
    return res.status(404).json({
      success: false,
      error: 'Plan not found',
    });
  }

  res.json({
    success: true,
    data: { plan },
  });
});

// ===========================================
// AUTHENTICATED ENDPOINTS
// ===========================================

/**
 * Get current subscription
 * GET /api/v1/subscriptions/me
 */
router.get('/me', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const subscription = await subscriptionService.getSubscription(userId);

    if (!subscription) {
      return res.json({
        success: true,
        data: { subscription: null, hasSubscription: false },
      });
    }

    // Get plan details
    const plan = PLANS[subscription.plan];

    res.json({
      success: true,
      data: {
        subscription,
        plan,
        hasSubscription: true,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Create subscription
 * POST /api/v1/subscriptions
 */
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { plan, billingInterval, paymentMethodId } = req.body;

    if (!plan || !billingInterval) {
      return res.status(400).json({
        success: false,
        error: 'Plan and billing interval are required',
      });
    }

    // Determine user type from role
    const userType = req.user?.role === 'driver' ? UserType.DRIVER : UserType.RIDER;

    const result = await subscriptionService.createSubscription({
      userId,
      userType,
      plan,
      billingInterval,
      paymentMethodId,
    });

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    if (error.message.includes('already has an active subscription')) {
      return res.status(409).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Create checkout session (for Stripe hosted checkout)
 * POST /api/v1/subscriptions/checkout
 */
router.post('/checkout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { plan, billingInterval, successUrl, cancelUrl } = req.body;

    if (!plan || !billingInterval || !successUrl || !cancelUrl) {
      return res.status(400).json({
        success: false,
        error: 'Plan, billing interval, success URL, and cancel URL are required',
      });
    }

    // Get or create Stripe customer
    const customerId = await stripeService.getOrCreateCustomer({
      userId,
      email: `user_${userId}@example.com`, // This would come from user service
    }).then(c => c.id);

    const session = await stripeService.createCheckoutSession({
      customerId,
      plan,
      billingInterval,
      successUrl,
      cancelUrl,
      trialDays: config.subscription.trialDays,
    });

    res.json({
      success: true,
      data: {
        checkoutUrl: session.url,
        sessionId: session.id,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Update subscription plan (simple)
 * PATCH /api/v1/subscriptions/me/plan
 */
router.patch('/me/plan', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { plan, billingInterval } = req.body;

    if (!plan) {
      return res.status(400).json({
        success: false,
        error: 'Plan is required',
      });
    }

    const subscription = await subscriptionService.updatePlan(userId, plan, billingInterval);

    res.json({
      success: true,
      data: { subscription },
    });
  } catch (error: any) {
    if (error.message.includes('No active subscription')) {
      return res.status(404).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Preview plan change (upgrade/downgrade)
 * GET /api/v1/subscriptions/me/plan-change/preview
 */
router.get('/me/plan-change/preview', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { plan, billingInterval } = req.query;

    if (!plan) {
      return res.status(400).json({
        success: false,
        error: 'Plan is required',
      });
    }

    const preview = await subscriptionService.previewPlanChange(
      userId,
      plan as SubscriptionPlan,
      billingInterval as BillingInterval | undefined
    );

    res.json({
      success: true,
      data: preview,
    });
  } catch (error: any) {
    if (error.message.includes('No active subscription') ||
        error.message.includes('Cannot change plan')) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Execute plan upgrade or downgrade
 * POST /api/v1/subscriptions/me/plan-change
 */
router.post('/me/plan-change', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    // Get subscription ID
    const subscription = await subscriptionService.getSubscription(userId);
    if (!subscription) {
      return res.status(404).json({
        success: false,
        error: 'No active subscription found',
      });
    }

    const {
      newPlan,
      newBillingInterval,
      prorationBehavior = 'create_prorations',
      effectiveDate = 'now'
    } = req.body;

    if (!newPlan) {
      return res.status(400).json({
        success: false,
        error: 'newPlan is required',
      });
    }

    const result = await subscriptionService.upgradeDowngrade({
      subscriptionId: subscription.id,
      newPlan,
      newBillingInterval,
      prorationBehavior,
      effectiveDate,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    if (error.message.includes('Subscription not found') ||
        error.message.includes('Cannot change plan') ||
        error.message.includes('not available for')) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Compare plans
 * GET /api/v1/subscriptions/plans/compare
 */
router.get('/plans/compare', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { plan1, plan2 } = req.query;

    if (!plan1 || !plan2) {
      return res.status(400).json({
        success: false,
        error: 'plan1 and plan2 are required',
      });
    }

    const planDef1 = PLANS[plan1 as SubscriptionPlan];
    const planDef2 = PLANS[plan2 as SubscriptionPlan];

    if (!planDef1 || !planDef2) {
      return res.status(404).json({
        success: false,
        error: 'One or both plans not found',
      });
    }

    // Compare benefits
    const benefitKeys = Object.keys(planDef1.benefits) as (keyof typeof planDef1.benefits)[];
    const comparison = benefitKeys.map((key) => ({
      benefit: key,
      plan1Value: planDef1.benefits[key],
      plan2Value: planDef2.benefits[key],
      plan2Better: (() => {
        const v1 = planDef1.benefits[key];
        const v2 = planDef2.benefits[key];
        if (typeof v1 === 'number' && typeof v2 === 'number') return v2 > v1;
        if (typeof v1 === 'boolean' && typeof v2 === 'boolean') return v2 && !v1;
        if (v1 === null && v2 !== null) return true;
        return false;
      })(),
    }));

    res.json({
      success: true,
      data: {
        plan1: {
          id: plan1,
          name: planDef1.name,
          monthlyPrice: planDef1.monthlyPrice,
          yearlyPrice: planDef1.yearlyPrice,
          benefits: planDef1.benefits,
        },
        plan2: {
          id: plan2,
          name: planDef2.name,
          monthlyPrice: planDef2.monthlyPrice,
          yearlyPrice: planDef2.yearlyPrice,
          benefits: planDef2.benefits,
        },
        comparison,
        recommendation: planDef2.monthlyPrice > planDef1.monthlyPrice
          ? `${planDef2.name} offers enhanced benefits for power users`
          : `${planDef1.name} provides better value for most users`,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Cancel subscription
 * POST /api/v1/subscriptions/me/cancel
 */
router.post('/me/cancel', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const { immediately, reason } = req.body;

    const subscription = await subscriptionService.cancelSubscription(userId, immediately, reason);

    res.json({
      success: true,
      data: { subscription },
      message: immediately
        ? 'Subscription cancelled immediately'
        : 'Subscription will be cancelled at the end of the billing period',
    });
  } catch (error: any) {
    if (error.message.includes('No active subscription')) {
      return res.status(404).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Resume cancelled subscription
 * POST /api/v1/subscriptions/me/resume
 */
router.post('/me/resume', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const subscription = await subscriptionService.resumeSubscription(userId);

    res.json({
      success: true,
      data: { subscription },
      message: 'Subscription resumed',
    });
  } catch (error: any) {
    if (error.message.includes('not scheduled for cancellation')) {
      return res.status(400).json({
        success: false,
        error: error.message,
      });
    }
    next(error);
  }
});

/**
 * Get usage stats
 * GET /api/v1/subscriptions/me/usage
 */
router.get('/me/usage', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const usage = await subscriptionService.getUsageStats(userId);

    if (!usage) {
      return res.status(404).json({
        success: false,
        error: 'No subscription found',
      });
    }

    res.json({
      success: true,
      data: { usage },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Apply benefits to a ride
 * POST /api/v1/subscriptions/benefits/apply
 */
router.post('/benefits/apply', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId, rideId, baseFare, surgeMultiplier, distanceMiles } = req.body;

    if (!userId || !rideId || baseFare === undefined || surgeMultiplier === undefined) {
      return res.status(400).json({
        success: false,
        error: 'userId, rideId, baseFare, and surgeMultiplier are required',
      });
    }

    const result = await subscriptionService.applyBenefits({
      userId,
      rideId,
      baseFare,
      surgeMultiplier,
      distanceMiles: distanceMiles || 0,
    });

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Check priority matching benefit
 * GET /api/v1/subscriptions/benefits/priority-matching/:userId
 */
router.get('/benefits/priority-matching/:userId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const hasPriority = await subscriptionService.hasPriorityMatching(userId);

    res.json({
      success: true,
      data: { hasPriorityMatching: hasPriority },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Check free cancellation benefit
 * GET /api/v1/subscriptions/benefits/free-cancellation/:userId
 */
router.get('/benefits/free-cancellation/:userId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const hasFreeCancellation = await subscriptionService.hasFreeCancellation(userId);

    res.json({
      success: true,
      data: { hasFreeCancellation },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Check driver priority visibility
 * GET /api/v1/subscriptions/benefits/priority-visibility/:driverId
 */
router.get('/benefits/priority-visibility/:driverId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { driverId } = req.params;
    const hasPriority = await subscriptionService.hasPriorityVisibility(driverId);

    res.json({
      success: true,
      data: { hasPriorityVisibility: hasPriority },
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// PAYMENT METHODS
// ===========================================

/**
 * Get setup intent for adding payment method
 * POST /api/v1/subscriptions/payment-methods/setup
 */
router.post('/payment-methods/setup', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const customer = await stripeService.getOrCreateCustomer({
      userId,
      email: `user_${userId}@example.com`,
    });

    const setupIntent = await stripeService.createSetupIntent(customer.id);

    res.json({
      success: true,
      data: {
        clientSecret: setupIntent.client_secret,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Get saved payment methods
 * GET /api/v1/subscriptions/payment-methods
 */
router.get('/payment-methods', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const customer = await stripeService.getOrCreateCustomer({
      userId,
      email: `user_${userId}@example.com`,
    });

    const methods = await stripeService.getPaymentMethods(customer.id);

    res.json({
      success: true,
      data: {
        paymentMethods: methods.map((m) => ({
          id: m.id,
          brand: m.card?.brand,
          last4: m.card?.last4,
          expMonth: m.card?.exp_month,
          expYear: m.card?.exp_year,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

// ===========================================
// INVOICES
// ===========================================

/**
 * Get invoices
 * GET /api/v1/subscriptions/invoices
 */
router.get('/invoices', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const customer = await stripeService.getOrCreateCustomer({
      userId,
      email: `user_${userId}@example.com`,
    });

    const invoices = await stripeService.getInvoices(customer.id);

    res.json({
      success: true,
      data: {
        invoices: invoices.map((inv) => ({
          id: inv.id,
          number: inv.number,
          status: inv.status,
          amount: inv.amount_due / 100,
          currency: inv.currency,
          pdfUrl: inv.invoice_pdf,
          createdAt: new Date(inv.created * 1000),
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
