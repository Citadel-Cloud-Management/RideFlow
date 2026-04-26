/**
 * Onboarding Service API Routes
 *
 * All routes are prefixed with /api/v1/onboarding by the Express app.
 * Zod validation is applied inline before calling the service layer.
 */

import { Router, Request, Response, NextFunction } from 'express';
import {
  signupSchema,
  verifyEmailSchema,
  createTenantSchema,
  startTrialSchema,
  setupWizardSchema,
  completeOnboardingSchema,
  progressQuerySchema,
} from '../types';
import * as onboardingService from '../services/onboardingService';

const router = Router();

/**
 * POST /onboarding/signup
 * Start the signup flow — registers user via auth-service and initializes state.
 */
router.post(
  '/signup',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dto = signupSchema.parse(req.body);
      const result = await onboardingService.startSignup(dto);

      res.status(201).json({
        success: true,
        data: result,
        error: null,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /onboarding/verify-email
 * Verify the new user's email address.
 */
router.post(
  '/verify-email',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, token } = verifyEmailSchema.parse(req.body);
      const progress = await onboardingService.verifyEmail(userId, token);

      res.json({
        success: true,
        data: progress,
        error: null,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /onboarding/create-tenant
 * Create a tenant workspace (requires email verified).
 */
router.post(
  '/create-tenant',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dto = createTenantSchema.parse(req.body);
      const result = await onboardingService.createTenantForUser(dto);

      res.status(201).json({
        success: true,
        data: result,
        error: null,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /onboarding/start-trial
 * Start a Stripe trial subscription for the tenant.
 */
router.post(
  '/start-trial',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { tenantId } = startTrialSchema.parse(req.body);
      // userId is required to update onboarding state — accept from body or query
      const userId = (req.body.userId ?? req.query.userId) as string;
      if (!userId) {
        return res.status(400).json({
          success: false,
          data: null,
          error: { code: 'VALIDATION_FAILED', message: 'userId is required' },
        });
      }

      const progress = await onboardingService.startTrial(tenantId, userId);

      res.json({
        success: true,
        data: progress,
        error: null,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /onboarding/progress?userId=<uuid>
 * Get the current onboarding progress for a user.
 */
router.get(
  '/progress',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = progressQuerySchema.parse({ userId: req.query.userId });
      const progress = await onboardingService.getOnboardingProgress(userId);

      res.json({
        success: true,
        data: progress,
        error: null,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /onboarding/setup
 * Configure tenant settings (brand, payment gateway, first driver).
 */
router.post(
  '/setup',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dto = setupWizardSchema.parse(req.body);
      await onboardingService.setupWizard(dto);

      // Mark CONFIGURE_BRAND as complete if brand settings provided
      if (dto.brandName || dto.brandColor || dto.logoUrl) {
        const userId = req.body.userId as string | undefined;
        if (userId) {
          await onboardingService.completeStep(userId, 'CONFIGURE_BRAND');
        }
      }

      // Mark ADD_PAYMENT as complete if payment gateway provided
      if (dto.paymentGateway) {
        const userId = req.body.userId as string | undefined;
        if (userId) {
          await onboardingService.completeStep(userId, 'ADD_PAYMENT');
        }
      }

      // Mark INVITE_DRIVER as complete if driver email provided
      if (dto.firstDriverEmail) {
        const userId = req.body.userId as string | undefined;
        if (userId) {
          await onboardingService.completeStep(userId, 'INVITE_DRIVER');
        }
      }

      res.json({
        success: true,
        data: { message: 'Setup completed' },
        error: null,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /onboarding/complete
 * Mark the onboarding flow as fully complete (FIRST_RIDE done).
 */
router.post(
  '/complete',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = completeOnboardingSchema.parse(req.body);
      const progress = await onboardingService.completeStep(userId, 'FIRST_RIDE');

      res.json({
        success: true,
        data: progress,
        error: null,
      });
    } catch (error) {
      next(error);
    }
  },
);

export const onboardingRoutes = router;
export default onboardingRoutes;
