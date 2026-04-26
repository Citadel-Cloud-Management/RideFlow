/**
 * Auth Service API Routes
 */

import { Router, Request, Response, NextFunction } from 'express';
import { authService } from '../services/authService';
import { tokenService } from '../services/tokenService';
import { otpService } from '../services/otpService';
import { oauthService } from '../services/oauthService';
import { passwordResetService } from '../services/passwordResetService';
import { validateRequest } from '../middleware/validation';
import { authenticate } from '../middleware/auth';
import { authRateLimiter } from '../middleware/rateLimit';
import {
  registerSchema,
  loginSchema,
  phoneLoginSchema,
  verifyOTPSchema,
  refreshTokenSchema,
  changePasswordSchema,
} from '../validators/authSchemas';
import { logger } from '../config/logger';

const router = Router();

/**
 * POST /auth/register
 * Register a new user
 */
router.post(
  '/register',
  authRateLimiter,
  validateRequest(registerSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.register(req.body);
      res.status(201).json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.tokens.accessToken,
          refreshToken: result.tokens.refreshToken,
          expiresIn: result.tokens.expiresIn,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/login
 * Login with email/phone and password
 */
router.post(
  '/login',
  authRateLimiter,
  validateRequest(loginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.login({
        ...req.body,
        deviceId: req.headers['x-device-id'] as string,
      });
      res.json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.tokens.accessToken,
          refreshToken: result.tokens.refreshToken,
          expiresIn: result.tokens.expiresIn,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/login/phone
 * Request OTP for phone login
 */
router.post(
  '/login/phone',
  authRateLimiter,
  validateRequest(phoneLoginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { phone, channel } = req.body;

      const result = await otpService.sendOTP(phone, channel || 'sms');

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/login/phone/resend
 * Resend OTP for phone login
 */
router.post(
  '/login/phone/resend',
  authRateLimiter,
  validateRequest(phoneLoginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { phone, channel } = req.body;

      const result = await otpService.resendOTP(phone, channel || 'sms');

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/login/phone/verify
 * Verify phone OTP and login
 */
router.post(
  '/login/phone/verify',
  authRateLimiter,
  validateRequest(verifyOTPSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { phone, otp } = req.body;
      const deviceId = req.headers['x-device-id'] as string;

      const result = await otpService.verifyOTP(phone, otp, deviceId);

      res.json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.tokens?.accessToken,
          refreshToken: result.tokens?.refreshToken,
          expiresIn: result.tokens?.expiresIn,
          isNewUser: result.isNewUser,
          message: result.message,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/oauth/:provider
 * OAuth login/register
 */
router.post(
  '/oauth/:provider',
  authRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { provider } = req.params;
      const { token } = req.body;

      const deviceId = req.headers['x-device-id'] as string;

      if (![google, apple, facebook].includes(provider)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_PROVIDER',
            message: 'Invalid OAuth provider',
          },
        });
      }

      if (!token) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_TOKEN',
            message: 'OAuth token is required',
          },
        });
      }

      const result = await oauthService.verifyOAuth(
        provider as 'google' | 'apple' | 'facebook',
        token,
        deviceId
      );

      res.json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.tokens.accessToken,
          refreshToken: result.tokens.refreshToken,
          expiresIn: result.tokens.expiresIn,
          isNewUser: result.isNewUser,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);
);

/**
 * POST /auth/refresh
 * Refresh access token
 */
router.post(
  '/refresh',
  validateRequest(refreshTokenSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { refreshToken } = req.body;
      const tokens = await authService.refreshToken(refreshToken);

      res.json({
        success: true,
        data: {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresIn: tokens.expiresIn,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/logout
 * Logout and invalidate session
 */
router.post(
  '/logout',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, sessionId } = req.user!;
      await authService.logout(userId, sessionId);

      res.json({
        success: true,
        data: {
          message: 'Logged out successfully',
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/logout/all
 * Logout from all devices
 */
router.post(
  '/logout/all',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.user!;
      await authService.logoutAll(userId);

      res.json({
        success: true,
        data: {
          message: 'Logged out from all devices',
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /auth/me
 * Get current user
 */
router.get(
  '/me',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.user!;
      const user = await authService.getUserById(userId);

      if (!user) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'USER_NOT_FOUND',
            message: 'User not found',
          },
        });
      }

      res.json({
        success: true,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/password/change
 * Change password
 */
router.post(
  '/password/change',
  authenticate,
  validateRequest(changePasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.user!;
      const { currentPassword, newPassword } = req.body;

      await authService.changePassword(userId, currentPassword, newPassword);

      res.json({
        success: true,
        data: {
          message: 'Password changed successfully. Please login again.',
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/password/reset
 * Request password reset
 */
router.post(
  '/password/reset',
  authRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email } = req.body;

      // TODO: Implement password reset email
      // await passwordResetService.sendResetEmail(email);

      // Always return success to prevent email enumeration
      res.json({
        success: true,
        data: {
          message: 'If an account exists with this email, a reset link has been sent.',
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/phone/send-otp
 * Send OTP to verify a new phone number (for authenticated users)
 */
router.post(
  '/phone/send-otp',
  authenticate,
  authRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { phone, channel } = req.body;

      const result = await otpService.sendOTP(phone, channel || 'sms');

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/phone/verify
 * Verify and update phone for authenticated user
 */
router.post(
  '/phone/verify',
  authenticate,
  authRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.user!;
      const { phone, otp } = req.body;

      const result = await otpService.verifyPhoneForUser(userId, phone, otp);

      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/verify-token
 * Verify a token is valid (internal use)
 */
router.post(
  '/verify-token',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token } = req.body;

      if (!token) {
        return res.status(400).json({
          success: false,
          valid: false,
        });
      }

      const payload = await tokenService.verifyAccessToken(token);
      const isSessionValid = await authService.verifySession(payload);

      res.json({
        success: true,
        valid: isSessionValid,
        payload: isSessionValid ? payload : undefined,
      });
    } catch (error) {
      res.json({
        success: true,
        valid: false,
      });
    }
  }
);

export const authRoutes = router;
export default authRoutes;
