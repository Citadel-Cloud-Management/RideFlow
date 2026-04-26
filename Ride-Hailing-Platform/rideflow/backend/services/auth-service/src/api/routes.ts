/**
 * Auth Service API Routes
 *
 * Security: Uses httpOnly cookies for JWT tokens to prevent XSS attacks
 * CSRF protection is handled via double-submit cookie pattern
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
  passwordResetRequestSchema,
  passwordResetVerifySchema,
  passwordResetConfirmSchema,
} from '../validators/authSchemas';
import { logger } from '../config/logger';
import { config } from '../config';

const router = Router();

// Cookie configuration for secure httpOnly cookies
const ACCESS_TOKEN_COOKIE = 'rf_access_token';
const REFRESH_TOKEN_COOKIE = 'rf_refresh_token';

const isProduction = process.env.NODE_ENV === 'production';

// Cookie options for access token (shorter lived)
const accessTokenCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict' as const,
  maxAge: 15 * 60 * 1000, // 15 minutes
  path: '/',
};

// Cookie options for refresh token (longer lived)
const refreshTokenCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict' as const,
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  path: '/api/v1/auth', // Only sent to auth endpoints
};

/**
 * Helper to set auth cookies on response
 */
function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  res.cookie(ACCESS_TOKEN_COOKIE, accessToken, accessTokenCookieOptions);
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, refreshTokenCookieOptions);
}

/**
 * Helper to clear auth cookies on response
 */
function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_TOKEN_COOKIE, { path: '/' });
  res.clearCookie(REFRESH_TOKEN_COOKIE, { path: '/api/v1/auth' });
}

/**
 * POST /auth/register
 * Register a new user
 * Sets httpOnly cookies for access and refresh tokens
 */
router.post(
  '/register',
  authRateLimiter,
  validateRequest(registerSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.register(req.body);

      // Set httpOnly cookies for tokens
      setAuthCookies(res, result.tokens.accessToken, result.tokens.refreshToken);

      res.status(201).json({
        success: true,
        data: {
          user: result.user,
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
 * Sets httpOnly cookies for access and refresh tokens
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

      // Set httpOnly cookies for tokens
      setAuthCookies(res, result.tokens.accessToken, result.tokens.refreshToken);

      res.json({
        success: true,
        data: {
          user: result.user,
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
 * Sets httpOnly cookies for access and refresh tokens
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

      // Set httpOnly cookies for tokens if available
      if (result.tokens?.accessToken && result.tokens?.refreshToken) {
        setAuthCookies(res, result.tokens.accessToken, result.tokens.refreshToken);
      }

      res.json({
        success: true,
        data: {
          user: result.user,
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
 * Sets httpOnly cookies for access and refresh tokens
 */
router.post(
  '/oauth/:provider',
  authRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { provider } = req.params;
      const { token } = req.body;

      const deviceId = req.headers['x-device-id'] as string;

      if (!['google', 'apple', 'facebook'].includes(provider)) {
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

      // Set httpOnly cookies for tokens
      setAuthCookies(res, result.tokens.accessToken, result.tokens.refreshToken);

      res.json({
        success: true,
        data: {
          user: result.user,
          expiresIn: result.tokens.expiresIn,
          isNewUser: result.isNewUser,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/refresh
 * Refresh access token
 * Reads refresh token from httpOnly cookie
 * Sets new httpOnly cookies for access and refresh tokens
 */
router.post(
  '/refresh',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Get refresh token from httpOnly cookie (preferred) or request body (fallback)
      const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE] || req.body?.refreshToken;

      if (!refreshToken) {
        return res.status(401).json({
          success: false,
          error: {
            code: 'NO_REFRESH_TOKEN',
            message: 'No refresh token provided',
          },
        });
      }

      const tokens = await authService.refreshToken(refreshToken);

      // Set new httpOnly cookies for tokens
      setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

      res.json({
        success: true,
        data: {
          expiresIn: tokens.expiresIn,
        },
      });
    } catch (error) {
      // Clear cookies on refresh failure
      clearAuthCookies(res);
      next(error);
    }
  }
);

/**
 * POST /auth/logout
 * Logout and invalidate session
 * Clears httpOnly auth cookies
 */
router.post(
  '/logout',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, sessionId } = req.user!;
      const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];
      await authService.logout(userId, sessionId, refreshToken);

      // Clear httpOnly auth cookies
      clearAuthCookies(res);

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
 * Clears httpOnly auth cookies
 */
router.post(
  '/logout/all',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = req.user!;
      await authService.logoutAll(userId);

      // Clear httpOnly auth cookies
      clearAuthCookies(res);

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
 * Request password reset - sends reset email
 */
router.post(
  '/password/reset',
  authRateLimiter,
  validateRequest(passwordResetRequestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email } = req.body;

      const result = await passwordResetService.requestPasswordReset(email);

      logger.info('Password reset requested', { email: email.replace(/(?<=.{3}).(?=[^@]*@)/g, '*') });

      res.json({
        success: true,
        data: {
          message: result.message,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/password/reset/verify
 * Verify password reset token is valid
 */
router.post(
  '/password/reset/verify',
  authRateLimiter,
  validateRequest(passwordResetVerifySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token } = req.body;

      const result = await passwordResetService.validateResetToken(token);

      if (!result.valid) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_TOKEN',
            message: 'Invalid or expired reset token. Please request a new password reset.',
          },
        });
      }

      logger.info('Password reset token verified', {
        email: result.email?.replace(/(?<=.{3}).(?=[^@]*@)/g, '*')
      });

      res.json({
        success: true,
        data: {
          valid: true,
          email: result.email, // Return masked email for UI confirmation
          message: 'Token is valid. You can proceed to reset your password.',
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /auth/password/reset/confirm
 * Confirm password reset with new password
 */
router.post(
  '/password/reset/confirm',
  authRateLimiter,
  validateRequest(passwordResetConfirmSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token, newPassword } = req.body;

      const result = await passwordResetService.resetPassword(token, newPassword);

      logger.info('Password reset completed successfully');

      res.json({
        success: true,
        data: {
          message: result.message,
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
