/**
 * MFA Controller
 * Handles all MFA-related HTTP requests
 */

import { Request, Response } from 'express';
import { z } from 'zod';
import { mfaManager, MFAMethod } from '../mfa/mfaManager';
import { backupCodesManager } from '../mfa/backupCodes';
import { webAuthnProvider } from '../mfa/webauthn';
import { logger } from '../config/logger';
import type { RegistrationResponseJSON, AuthenticationResponseJSON } from '@simplewebauthn/types';

// Validation schemas
const setupTOTPSchema = z.object({
  email: z.string().email(),
});

const setupSMSSchema = z.object({
  phoneNumber: z.string().regex(/^\+?[1-9]\d{1,14}$/),
});

const setupEmailSchema = z.object({
  email: z.string().email(),
});

const verifySchema = z.object({
  method: z.enum(['totp', 'sms', 'email']),
  code: z.string().min(4).max(10),
});

const disableSchema = z.object({
  verificationCode: z.string(),
});

const validateChallengeSchema = z.object({
  challengeId: z.string(),
  code: z.string(),
});

const trustDeviceSchema = z.object({
  deviceName: z.string().optional(),
  trustLevel: z.enum(['partial', 'full']).default('partial'),
});

const webauthnRegistrationSchema = z.object({
  response: z.any(), // WebAuthn registration response
  deviceName: z.string().optional(),
});

const webauthnAuthenticationSchema = z.object({
  response: z.any(), // WebAuthn authentication response
});

/**
 * Setup TOTP (Authenticator App)
 */
export async function setupTOTP(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { email } = setupTOTPSchema.parse(req.body);

    const result = await mfaManager.setupTOTP(userId, email);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error('Error setting up TOTP:', error);
    res.status(500).json({
      error: 'Failed to setup TOTP',
      message: error.message,
    });
  }
}

/**
 * Setup SMS-based MFA
 */
export async function setupSMS(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { phoneNumber } = setupSMSSchema.parse(req.body);

    const result = await mfaManager.setupSMS(userId, phoneNumber);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error('Error setting up SMS:', error);
    res.status(500).json({
      error: 'Failed to setup SMS',
      message: error.message,
    });
  }
}

/**
 * Setup Email-based MFA
 */
export async function setupEmail(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { email } = setupEmailSchema.parse(req.body);

    const result = await mfaManager.setupEmail(userId, email);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error('Error setting up Email:', error);
    res.status(500).json({
      error: 'Failed to setup Email',
      message: error.message,
    });
  }
}

/**
 * Verify and enable MFA method
 */
export async function verifyAndEnable(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { method, code } = verifySchema.parse(req.body);

    const result = await mfaManager.verifyAndEnable(
      userId,
      method as MFAMethod,
      code
    );

    res.status(result.success ? 200 : 400).json(result);
  } catch (error: any) {
    logger.error('Error verifying MFA:', error);
    res.status(500).json({
      error: 'Failed to verify MFA',
      message: error.message,
    });
  }
}

/**
 * Disable MFA
 */
export async function disableMFA(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { verificationCode } = disableSchema.parse(req.body);

    const result = await mfaManager.disableMFA(userId, verificationCode);

    res.status(result ? 200 : 400).json({
      success: result,
      message: result ? 'MFA disabled successfully' : 'Failed to disable MFA',
    });
  } catch (error: any) {
    logger.error('Error disabling MFA:', error);
    res.status(500).json({
      error: 'Failed to disable MFA',
      message: error.message,
    });
  }
}

/**
 * Create MFA challenge for login
 */
export async function createChallenge(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.body.userId || req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const result = await mfaManager.createChallenge(userId);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error('Error creating MFA challenge:', error);
    res.status(500).json({
      error: 'Failed to create MFA challenge',
      message: error.message,
    });
  }
}

/**
 * Validate MFA challenge
 */
export async function validateChallenge(req: Request, res: Response): Promise<void> {
  try {
    const { challengeId, code } = validateChallengeSchema.parse(req.body);

    const result = await mfaManager.validateChallenge(challengeId, code);

    res.status(result.success ? 200 : 400).json(result);
  } catch (error: any) {
    logger.error('Error validating MFA challenge:', error);
    res.status(500).json({
      error: 'Failed to validate MFA challenge',
      message: error.message,
    });
  }
}

/**
 * Get MFA settings
 */
export async function getSettings(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const settings = await mfaManager.getSettings(userId);

    // Don't expose sensitive data
    if (settings) {
      const safeSettings = {
        enabled: settings.enabled,
        methods: settings.methods,
        primaryMethod: settings.primaryMethod,
        backupCodesGenerated: settings.backupCodesGenerated,
      };

      res.status(200).json({
        success: true,
        data: safeSettings,
      });
    } else {
      res.status(200).json({
        success: true,
        data: {
          enabled: false,
          methods: [],
          primaryMethod: null,
          backupCodesGenerated: false,
        },
      });
    }
  } catch (error: any) {
    logger.error('Error getting MFA settings:', error);
    res.status(500).json({
      error: 'Failed to get MFA settings',
      message: error.message,
    });
  }
}

/**
 * Generate backup codes
 */
export async function generateBackupCodes(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    // Verify MFA is enabled
    const settings = await mfaManager.getSettings(userId);
    if (!settings || !settings.enabled) {
      res.status(400).json({
        error: 'MFA not enabled',
        message: 'Please enable MFA before generating backup codes',
      });
      return;
    }

    const codes = await mfaManager.generateBackupCodes(userId);

    res.status(200).json({
      success: true,
      data: {
        codes,
        message: 'Save these codes in a secure location. Each code can only be used once.',
      },
    });
  } catch (error: any) {
    logger.error('Error generating backup codes:', error);
    res.status(500).json({
      error: 'Failed to generate backup codes',
      message: error.message,
    });
  }
}

/**
 * Get backup codes metadata
 */
export async function getBackupCodesMetadata(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const metadata = await backupCodesManager.getMetadata(userId);

    res.status(200).json({
      success: true,
      data: metadata,
    });
  } catch (error: any) {
    logger.error('Error getting backup codes metadata:', error);
    res.status(500).json({
      error: 'Failed to get backup codes metadata',
      message: error.message,
    });
  }
}

/**
 * Trust device
 */
export async function trustDevice(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { deviceName, trustLevel } = trustDeviceSchema.parse(req.body);

    // Generate trust token
    const crypto = await import('crypto');
    const trustToken = crypto.randomBytes(64).toString('base64url');
    const trustTokenHash = crypto.createHash('sha256').update(trustToken).digest('hex');

    // Store in database (implementation depends on your DB setup)
    // This is a simplified example
    const deviceData = {
      userId,
      trustToken,
      trustTokenHash,
      deviceName: deviceName || req.headers['user-agent'] || 'Unknown Device',
      trustLevel,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
    };

    res.status(200).json({
      success: true,
      data: {
        trustToken,
        expiresAt: deviceData.expiresAt,
        message: 'Device marked as trusted',
      },
    });
  } catch (error: any) {
    logger.error('Error trusting device:', error);
    res.status(500).json({
      error: 'Failed to trust device',
      message: error.message,
    });
  }
}

/**
 * WebAuthn: Start registration
 */
export async function startWebAuthnRegistration(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    const userName = req.user?.name;
    const userEmail = req.user?.email;

    if (!userId || !userName || !userEmail) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const options = await webAuthnProvider.generateRegistrationOptions(
      userId,
      userName,
      userEmail
    );

    res.status(200).json({
      success: true,
      data: options,
    });
  } catch (error: any) {
    logger.error('Error starting WebAuthn registration:', error);
    res.status(500).json({
      error: 'Failed to start WebAuthn registration',
      message: error.message,
    });
  }
}

/**
 * WebAuthn: Verify registration
 */
export async function verifyWebAuthnRegistration(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { response, deviceName } = webauthnRegistrationSchema.parse(req.body);

    const result = await webAuthnProvider.verifyRegistration(
      userId,
      response as RegistrationResponseJSON,
      deviceName
    );

    res.status(result.verified ? 200 : 400).json({
      success: result.verified,
      data: result.credential,
      message: result.verified ? 'WebAuthn credential registered' : 'Registration failed',
    });
  } catch (error: any) {
    logger.error('Error verifying WebAuthn registration:', error);
    res.status(500).json({
      error: 'Failed to verify WebAuthn registration',
      message: error.message,
    });
  }
}

/**
 * WebAuthn: Start authentication
 */
export async function startWebAuthnAuthentication(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.body.userId || req.user?.userId;

    const options = await webAuthnProvider.generateAuthenticationOptions(userId);

    res.status(200).json({
      success: true,
      data: options,
    });
  } catch (error: any) {
    logger.error('Error starting WebAuthn authentication:', error);
    res.status(500).json({
      error: 'Failed to start WebAuthn authentication',
      message: error.message,
    });
  }
}

/**
 * WebAuthn: Verify authentication
 */
export async function verifyWebAuthnAuthentication(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.body.userId || req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { response } = webauthnAuthenticationSchema.parse(req.body);

    const result = await webAuthnProvider.verifyAuthentication(userId, response as AuthenticationResponseJSON);

    res.status(result.verified ? 200 : 400).json({
      success: result.verified,
      data: { deviceId: result.deviceId },
      message: result.verified ? 'WebAuthn authentication successful' : 'Authentication failed',
    });
  } catch (error: any) {
    logger.error('Error verifying WebAuthn authentication:', error);
    res.status(500).json({
      error: 'Failed to verify WebAuthn authentication',
      message: error.message,
    });
  }
}
